from core.permissions import ALL_ROLES

EDITOR = "role_a"
REVIEWER = "role_b"

USED_ROLES = (EDITOR, REVIEWER)

READ = ALL_ROLES
WRITE = (EDITOR,)
APPROVE = (REVIEWER,)
