"""Limit PalMind to grades 1-6 and link games to the city's game-hall buildings.

* adds ``educational_games.building_slot`` (1..6 = which game hall shows the game)
* permanently deletes grades 7-12 and everything that belongs to them
  (subjects -> lessons, content, questions, skills, games ... via ON DELETE CASCADE)
* removes books meant only for grades above 6 and clamps book/lab grade ranges to 6

Run ``python -m app.cli seed`` afterwards: it assigns every grade's games to the six halls.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-25
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

MAX_GRADE = 6


def upgrade() -> None:
    with op.batch_alter_table("educational_games") as batch:
        batch.add_column(sa.Column("building_slot", sa.Integer(), nullable=True))
        batch.create_index("ix_educational_games_building_slot", ["building_slot"])

    conn = op.get_bind()
    students = conn.execute(sa.text(
        "SELECT COUNT(*) FROM student_profiles sp JOIN grades g ON g.id = sp.grade_id WHERE g.number > :m"
    ), {"m": MAX_GRADE}).scalar()
    if students:
        raise RuntimeError(
            f"{students} student(s) are still enrolled in grades above {MAX_GRADE}. "
            "Move them to grades 1-6 (admin panel) or delete them, then run the migration again."
        )
    # SQLite needs foreign keys ON for the cascades (PalMind's engine enables it on every connection).
    conn.execute(sa.text("PRAGMA foreign_keys=ON"))
    conn.execute(sa.text("DELETE FROM grades WHERE number > :m"), {"m": MAX_GRADE})
    conn.execute(sa.text("DELETE FROM educational_books WHERE min_grade > :m"), {"m": MAX_GRADE})
    conn.execute(sa.text("UPDATE educational_books SET max_grade = :m WHERE max_grade > :m"), {"m": MAX_GRADE})
    conn.execute(sa.text("UPDATE virtual_labs SET max_grade = :m WHERE max_grade > :m"), {"m": MAX_GRADE})


def downgrade() -> None:
    # Deleted grade data cannot be restored; only the schema change is reverted.
    with op.batch_alter_table("educational_games") as batch:
        batch.drop_index("ix_educational_games_building_slot")
        batch.drop_column("building_slot")
