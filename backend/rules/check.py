import ast
import io
import sys
import tokenize
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES_FILE = ROOT / "rules" / "frame-rules.toml"


def load(path: Path = RULES_FILE) -> dict:
    return tomllib.loads(path.read_text(encoding="utf-8"))


def rel(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def py_files(root: Path, package: str, skip=("tests", "migrations")):
    for path in (root / package).rglob("*.py"):
        parts = path.relative_to(root).parts
        if "__pycache__" in parts or any(s in parts for s in skip):
            continue
        yield path


def parse(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding="utf-8"))


def imported_packages(tree: ast.Module, local: set) -> set:
    found = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            found.add(node.module.split(".")[0])
    return found & local


def groups(rules: dict) -> dict:
    apps = rules["apps"]
    return {"frame": set(apps["frame"]), "config": {apps["config"]}, "domain": set(apps["domain"])}


def check_dependencies(rules: dict, root: Path) -> list:
    g = groups(rules)
    local = g["frame"] | g["config"] | g["domain"]
    dep = rules["dependencies"]
    banned_for_frame = set().union(*(g[name] for name in dep["frame_must_not_import"]))
    doors = set(dep["core_to_users_doors"])
    out = []
    for package in sorted(g["frame"]):
        for path in py_files(root, package):
            used = imported_packages(parse(path), local)
            for hit in sorted(used & banned_for_frame):
                out.append(f"DEP-1 {rel(path, root)}: 틀이 {hit} 를 import 합니다")
            if package == "core" and "users" in used and rel(path, root) not in doors:
                out.append(f"DEP-2 {rel(path, root)}: core 가 정해진 입구 밖에서 users 를 import 합니다")
    allowed = set(dep["domain_may_import"])
    for package in sorted(g["domain"]):
        for path in py_files(root, package):
            used = imported_packages(parse(path), local) - {package}
            for hit in sorted(used - allowed):
                out.append(f"DEP-3 {rel(path, root)}: 도메인 앱이 {hit} 를 import 합니다")
    return out


def check_layout(rules: dict, root: Path) -> list:
    layout = rules["layout"]
    out = []
    for app in rules["apps"]["domain"]:
        base = root / app
        for package in layout["domain_app_packages"]:
            if not (base / package / "__init__.py").is_file():
                out.append(f"LAY-1 {app}/{package}/: 도메인 앱은 이 하위 폴더를 둡니다")
            if (base / f"{package}.py").is_file():
                out.append(f"LAY-1 {app}/{package}.py: 한 파일 대신 {package}/ 폴더로 나눕니다")
        for name in layout["domain_app_files"]:
            if not (base / name).is_file():
                out.append(f"LAY-2 {app}/{name}: 도메인 앱에 이 파일이 필요합니다")
    limit = layout["frame_module_split_lines"]
    for app in rules["apps"]["frame"]:
        for path in sorted((root / app).glob("*.py")):
            lines = len(path.read_text(encoding="utf-8").splitlines())
            if lines > limit:
                out.append(f"LAY-3 {rel(path, root)}: {lines}줄, {limit}줄을 넘으면 같은 이름의 폴더로 나눕니다")
    if layout["lowercase_names"]:
        skip = set(layout["skip_dirs"])
        allowed = set(layout["lowercase_exceptions"])
        for path in root.rglob("*"):
            parts = path.relative_to(root).parts
            if any(p in skip for p in parts) or not path.is_file():
                continue
            if path.suffix in (".py", ".md", ".toml") and path.name != path.name.lower() and path.name not in allowed:
                out.append(f"LAY-4 {rel(path, root)}: 파일 이름은 소문자로 씁니다")
    return out


def class_assigns(node: ast.ClassDef) -> set:
    names = set()
    for item in node.body:
        if isinstance(item, ast.Assign):
            names.update(t.id for t in item.targets if isinstance(t, ast.Name))
        elif isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
            names.add(item.target.id)
    return names


def class_methods(node: ast.ClassDef) -> set:
    return {item.name for item in node.body if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef))}


def base_names(node: ast.ClassDef) -> set:
    return {b.id if isinstance(b, ast.Name) else getattr(b, "attr", "") for b in node.bases}


def check_viewsets(rules: dict, root: Path) -> list:
    vs = rules["viewsets"]
    out = []
    for app in rules["apps"]["domain"]:
        for path in py_files(root, app):
            for node in ast.walk(parse(path)):
                if not isinstance(node, ast.ClassDef):
                    continue
                bases, assigns, methods = base_names(node), class_assigns(node), class_methods(node)
                where = f"{rel(path, root)}:{node.name}"
                if vs["base"] in bases:
                    for name in vs["must_declare"]:
                        if name not in assigns:
                            out.append(f"VIEW-1 {where}: {name} 를 선언해야 합니다")
                    if set(vs["one_filter_style"]) <= assigns:
                        out.append(f"VIEW-2 {where}: 필터 방식은 하나만 씁니다")
                    for name in sorted(methods & set(vs["must_not_override"])):
                        out.append(f"VIEW-3 {where}: {name} 를 덮어쓰지 말고 선언으로 표현합니다")
                elif "APIView" in bases and not assigns & set(vs["api_views_must_declare_one_of"]):
                    out.append(f"VIEW-4 {where}: allowed_roles 나 permission_classes 를 선언해야 합니다")
    return out


def check_responses(rules: dict, root: Path) -> list:
    banned = set(rules["responses"]["domain_must_not_call"])
    out = []
    for app in rules["apps"]["domain"]:
        for path in py_files(root, app):
            for node in ast.walk(parse(path)):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in banned:
                    out.append(f"RES-1 {rel(path, root)}:{node.lineno}: {node.func.id}( 대신 success_response 를 씁니다")
    return out


def check_comments(rules: dict, root: Path) -> list:
    code = rules["code"]
    out = []
    for package in code["no_comments_in"]:
        if not (root / package).is_dir():
            continue
        for path in py_files(root, package, skip=tuple(code["comment_skip_dirs"])):
            source = path.read_text(encoding="utf-8")
            for tok in tokenize.generate_tokens(io.StringIO(source).readline):
                if tok.type == tokenize.COMMENT:
                    out.append(f"CODE-1 {rel(path, root)}:{tok.start[0]}: 주석을 쓰지 않습니다")
                    break
    return out


CHECKS = (check_dependencies, check_layout, check_viewsets, check_responses, check_comments)


def run(root: Path = ROOT, rules: dict | None = None) -> list:
    rules = rules or load()
    return [line for check in CHECKS for line in check(rules, root)]


def main() -> int:
    found = run()
    for line in found:
        print(line)
    print(f"위반 {len(found)}건")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
