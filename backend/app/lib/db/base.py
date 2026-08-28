from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Declarative base every ORM model in `app/models` inherits from."""
