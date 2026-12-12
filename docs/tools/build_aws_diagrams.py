"""Generate the Alloca deployment diagrams as self-contained SVGs and PNGs.

Install Graphviz and run `python -m pip install diagrams`.
Regenerate with `python docs/tools/build_aws_diagrams.py`.
"""

import os
import shutil
from base64 import b64encode
from html import escape
from pathlib import Path
from xml.etree import ElementTree as ET

import diagrams
from graphviz import Digraph

DIAGRAM_DIR = Path(__file__).resolve().parents[1] / "diagrams"
OUTPUT_DIR = DIAGRAM_DIR / "generated"
ICONS = Path(diagrams.__file__).resolve().parent.parent / "resources"
CLOUDFLARE_LOGO = ICONS / "saas/cdn/cloudflare.png"
WORKERS_ICON = DIAGRAM_DIR / "icons/cloudflare-workers.png"
TUNNEL_ICON = DIAGRAM_DIR / "icons/cloudflare-tunnel.png"
AWS_LOGO = ICONS / "aws/aws.png"
EC2_ICON = ICONS / "aws/compute/ec2.png"
S3_ICON = ICONS / "aws/storage/simple-storage-service-s3.png"
ACTIONS_ICON = ICONS / "onprem/ci/github-actions.png"
SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"

INK = "#242424"
MUTED = "#475569"
LINE = "#64748B"
CLOUDFLARE = ("#FFF7F1", "#D97757")
AWS = ("#EFF6FF", "#7298C5")
GITHUB = ("#F1F5F9", "#94A3B8")


def deployment_graph(title: str) -> Digraph:
    graph = Digraph(graph_attr={
        "label": title,
        "labelloc": "t",
        "labeljust": "l",
        "fontname": "Arial Bold",
        "fontsize": "22",
        "fontcolor": INK,
        "bgcolor": "white",
        "pad": "0.30",
        "nodesep": "0.38",
        "ranksep": "0.57",
        "rankdir": "LR",
        "dpi": "144",
    })
    graph.attr("node", shape="plain", fontname="Arial", fontcolor=INK)
    graph.attr("edge", fontname="Arial", fontsize="10", color=LINE,
               fontcolor=MUTED, penwidth="1.3", arrowsize="0.72")
    return graph


def icon_cell(icon: Path, size: int) -> str:
    if not icon.is_file():
        raise FileNotFoundError(f"Diagram icon missing: {icon}")
    return (
        f'<TD WIDTH="{size}" HEIGHT="{size}" FIXEDSIZE="TRUE">'
        f'<IMG SRC="{escape(icon.as_posix(), quote=True)}" SCALE="TRUE"/></TD>'
    )


def section(graph: Digraph, title: str, colors: tuple[str, str], icon: Path) -> None:
    background, border = colors
    label = (
        f'<<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="6"><TR>{icon_cell(icon, 23)}'
        f'<TD><B>{escape(title)}</B></TD></TR></TABLE>>'
    )
    graph.attr(label=label, labeljust="l", fontname="Arial", fontsize="13",
               fontcolor=INK, style="rounded,filled", fillcolor=background, color=border,
               margin="16")


def box(graph: Digraph, name: str, icon: Path, title: str, *details: str) -> None:
    body = "<BR/>".join(escape(line) for line in details)
    label = (
        f'<<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="2">'
        f'<TR>{icon_cell(icon, 48)}</TR>'
        f'<TR><TD><FONT POINT-SIZE="13"><B>{escape(title)}</B></FONT><BR/>'
        f'<FONT POINT-SIZE="10" COLOR="{MUTED}">{body}</FONT></TD></TR>'
        f'</TABLE>>'
    )
    graph.node(name, label)


def render(graph: Digraph, filename: str) -> None:
    ET.register_namespace("", SVG_NS)
    ET.register_namespace("xlink", XLINK_NS)
    svg = ET.fromstring(graph.pipe(format="svg"))
    for dimension in ("width", "height"):
        svg.set(dimension, svg.attrib[dimension].removesuffix("pt"))
    href = f"{{{XLINK_NS}}}href"
    for image in svg.iter(f"{{{SVG_NS}}}image"):
        encoded = b64encode(Path(image.attrib[href]).read_bytes()).decode("ascii")
        image.set(href, f"data:image/png;base64,{encoded}")

    ET.ElementTree(svg).write(OUTPUT_DIR / f"{filename}.svg", encoding="utf-8", xml_declaration=True)
    (OUTPUT_DIR / f"{filename}.png").write_bytes(graph.pipe(format="png"))


def build_runtime_diagram() -> None:
    graph = deployment_graph("Alloca | Hạ tầng vận hành")
    box(graph, "browser", ICONS / "onprem/client/users.png", "Trình duyệt",
        "alloca.hcmut.workers.dev")

    with graph.subgraph(name="cluster_cloudflare") as cloudflare:
        section(cloudflare, "Cloudflare", CLOUDFLARE, CLOUDFLARE_LOGO)
        box(cloudflare, "edge", CLOUDFLARE_LOGO, "Cloudflare Edge", "DNS · TLS")
        box(cloudflare, "assets", ICONS / "programming/framework/react.png",
            "Static Assets", "React SPA · HTML, JS, CSS")
        box(cloudflare, "worker", WORKERS_ICON, "Cloudflare Worker",
            "Workers VPC HTTP Service", "Binding ALLOCA_ORIGIN")
        cloudflare.edge("edge", "assets", "Trang và tệp tĩnh")
        cloudflare.edge("edge", "worker", "/api/* và /maps/*", weight="10")

    with graph.subgraph(name="cluster_aws") as aws:
        section(aws, "AWS · Sydney (ap-southeast-2)", AWS, AWS_LOGO)
        with aws.subgraph(name="cluster_ec2") as ec2:
            section(ec2, "Amazon EC2", ("#F8FAFC", "#A4B9D3"), EC2_ICON)
            box(ec2, "ingress", TUNNEL_ICON, "Điểm nhận Tunnel", "cloudflared · định tuyến nội bộ")
            box(ec2, "backend", ICONS / "programming/framework/spring.png",
                "Spring Boot · Docker", "127.0.0.1:8080")
            box(ec2, "mount", S3_ICON, "Mountpoint for S3", "/srv/alloca/maps · chỉ đọc")
            ec2.edge("ingress", "backend", "/api/* · no-store", weight="10")
            ec2.edge("ingress", "mount", "/maps/zones/*")
        box(aws, "database", ICONS / "aws/database/rds.png", "Amazon RDS",
            "PostgreSQL private · Single-AZ")
        box(aws, "maps", S3_ICON, "Amazon S3", "Ảnh sơ đồ tầng · bucket private")
        aws.edge("backend", "database", "JDBC TLS :5432")
        aws.edge("backend", "maps", "Ghi và xóa ảnh")
        aws.edge("mount", "maps", "Đọc ảnh")

    graph.edge("browser", "edge", "HTTPS", weight="10")
    graph.edge("worker", "ingress", "Cloudflare Tunnel", weight="10")
    render(graph, "alloca-aws-runtime")


def build_cicd_diagram() -> None:
    graph = deployment_graph("Alloca | Phát hành qua GitHub Actions")

    with graph.subgraph(name="cluster_github") as github:
        section(github, "GitHub Actions · aws-demo", GITHUB, ACTIONS_ICON)
        box(github, "trigger", ICONS / "onprem/vcs/github.png", "Run workflow",
            "workflow_dispatch · main")
        box(github, "build", ACTIONS_ICON, "Kiểm tra và build", "Maven verify · npm lint/test/build",
            "Worker test · Wrangler dry-run")
        github.edge("trigger", "build")

    with graph.subgraph(name="cluster_aws") as aws:
        section(aws, "AWS · Phát hành backend", AWS, AWS_LOGO)
        box(aws, "ecr", ICONS / "aws/compute/ec2-container-registry.png", "Amazon ECR",
            "alloca-backend:<Git SHA>")
        box(aws, "ssm", ICONS / "aws/management/systems-manager.png", "AWS Systems Manager",
            "Run Command")
        box(aws, "deploy", EC2_ICON, "Amazon EC2", "deploy-backend.sh · Docker",
            "Probe nội bộ: HTTP 401", "Rollback container nếu khởi động lỗi")
        aws.edge("ssm", "deploy", "Chạy script trên EC2")
        aws.edge("ecr", "deploy", "Pull image theo SHA", style="dashed")

    with graph.subgraph(name="cluster_cloudflare") as cloudflare:
        section(cloudflare, "Cloudflare · Phát hành frontend", CLOUDFLARE, CLOUDFLARE_LOGO)
        box(cloudflare, "release", WORKERS_ICON, "Cloudflare Worker", "Worker + VPC binding",
            "Static Assets: frontend/dist")
    box(graph, "smoke", ACTIONS_ICON, "Kiểm tra công khai",
        "React root · /api/v1/auth/me → 401")

    graph.edge("build", "ecr", "OIDC · push image", style="dashed")
    graph.edge("build", "ssm", "OIDC · gửi lệnh\nsau bước ECR")
    graph.edge("deploy", "release", "SSM Success\nActions chạy wrangler deploy")
    graph.edge("release", "smoke", "workers.dev")
    render(graph, "alloca-aws-cicd")


def ensure_graphviz_on_path() -> None:
    if shutil.which("dot"):
        return
    candidates = [
        Path(r"C:\Program Files\Graphviz\bin"),
        Path(r"C:\Program Files (x86)\Graphviz\bin"),
        Path.home() / "AppData" / "Local" / "Programs" / "Graphviz" / "bin",
    ]
    for candidate in candidates:
        if (candidate / "dot.exe").is_file():
            os.environ["PATH"] = f"{candidate}{os.pathsep}{os.environ.get('PATH', '')}"
            return


def main() -> None:
    ensure_graphviz_on_path()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    build_runtime_diagram()
    build_cicd_diagram()
    print(f"Generated diagrams in: {OUTPUT_DIR}")


if __name__ == "__main__":
    main()
