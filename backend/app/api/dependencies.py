import os
from typing import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker
from sqlmodel import SQLModel

from app.core.config import settings
from app.core.security import decode_access_token
from app.models.user import User, UserRole
from app.crud.crud_user import get_user_by_email

def _prepare_async_db_url(raw_url: str) -> tuple[str, dict]:
    """Normalize Postgres URLs for SQLAlchemy + asyncpg (e.g. Neon/Supabase)."""
    if raw_url.startswith("sqlite"):
        if os.environ.get("VERCEL") and raw_url == "sqlite+aiosqlite:///./quiz_hero.db":
            return "sqlite+aiosqlite:////tmp/quiz_hero.db", {"check_same_thread": False, "timeout": 15.0}
        return raw_url, {"check_same_thread": False, "timeout": 15.0}

    url = raw_url
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]

    parts = urlsplit(url)
    query_pairs = parse_qsl(parts.query, keep_blank_values=True)
    connect_args: dict = {}
    filtered_pairs: list[tuple[str, str]] = []
    for k, v in query_pairs:
        kl = k.lower()
        if kl == "sslmode":
            if v.lower() not in {"disable", "false", "0"}:
                connect_args["ssl"] = "require"
        elif kl == "channel_binding":
            continue
        else:
            filtered_pairs.append((k, v))

    clean_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered_pairs), parts.fragment))
    return clean_url, connect_args


_db_url, _db_connect_args = _prepare_async_db_url(settings.DATABASE_URL)
engine = create_async_engine(
    _db_url,
    echo=False,
    future=True,
    pool_pre_ping=True,
    connect_args=_db_connect_args,
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA synchronous=NORMAL;")
        cursor.execute("PRAGMA busy_timeout=5000;")
        cursor.close()

async_session_maker = sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False
)

_tables_initialized = False


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    global _tables_initialized
    if not _tables_initialized:
        await init_db()
    async with async_session_maker() as session:
        yield session

security = HTTPBearer(auto_error=True)
optional_security = HTTPBearer(auto_error=False)

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db_session)
) -> User:
    token = credentials.credentials
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    try:
        payload = decode_access_token(token)
        email = payload.get("email") or payload.get("sub")
        if not email:
            raise credentials_exception
    except Exception:
        raise credentials_exception

    user = await get_user_by_email(db, email)
    if user is None:
        raise credentials_exception
        
    return user

async def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(optional_security),
    db: AsyncSession = Depends(get_db_session)
) -> User | None:
    if credentials is None:
        return None

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = decode_access_token(credentials.credentials)
        email = payload.get("email") or payload.get("sub")
        if not email:
            raise credentials_exception
    except HTTPException:
        raise
    except Exception:
        raise credentials_exception

    user = await get_user_by_email(db, email)
    if user is None:
        raise credentials_exception

    return user

async def require_teacher(
    current_user: User = Depends(get_current_user)
) -> User:
    if current_user.role.upper() != UserRole.TEACHER.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access restricted: Faculty / Teacher privileges required."
        )
    return current_user

async def require_student(
    current_user: User = Depends(get_current_user)
) -> User:
    if current_user.role.upper() != UserRole.STUDENT.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access restricted: Student privileges required."
        )
    return current_user

async def init_db() -> None:
    global _tables_initialized
    if _tables_initialized:
        return
    # Ensure all SQLModel tables are registered before creating missing tables.
    import app.models  # noqa: F401
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    _tables_initialized = True
