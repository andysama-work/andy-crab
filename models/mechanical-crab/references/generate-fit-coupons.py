"""Generate millimeter 3MF coupons for pilot fastener clearance tests."""
import math
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
SIZE = 12
PITCH = 16
HEIGHT = 3
STEPS = 64


def make_mesh(diameter, center_x, center_y):
    vertices = []
    for z, inner in ((0, False), (0, True), (HEIGHT, False), (HEIGHT, True)):
        for index in range(STEPS):
            angle = math.tau * index / STEPS
            x, y = math.cos(angle), math.sin(angle)
            radius = diameter / 2 if inner else SIZE / (2 * max(abs(x), abs(y)))
            vertices.append((center_x + x * radius, center_y + y * radius, z))

    faces = []
    for i in range(STEPS):
        j = (i + 1) % STEPS
        o, h, t, u = i, i + STEPS, i + 2 * STEPS, i + 3 * STEPS
        no, nh, nt, nu = j, j + STEPS, j + 2 * STEPS, j + 3 * STEPS
        for a, b, c, d in ((o, no, nt, t), (h, u, nu, nh),
                           (t, nt, nu, u), (o, h, nh, no)):
            faces.extend(((a, b, c), (a, c, d)))

    incidence = Counter((a, b) for a, b, c in faces for a, b in ((a, b), (b, c), (c, a)))
    if not all(count == 1 and incidence[b, a] == 1 for (a, b), count in incidence.items()):
        raise ValueError("Coupon mesh is not a consistently oriented closed surface")
    return vertices, faces


def main():
    model = ET.Element("model", {"unit": "millimeter", "xmlns": CORE})
    resources = ET.SubElement(model, "resources")
    build = ET.SubElement(model, "build")
    for y, screw in enumerate((2.0, 2.5)):
        for x, clearance in enumerate((0.2, 0.4, 0.6)):
            diameter = screw + clearance
            object_id = str(y * 3 + x + 1)
            obj = ET.SubElement(resources, "object", id=object_id, type="model",
                                name=f"M{screw:g} hole {diameter:.1f} mm")
            mesh = ET.SubElement(obj, "mesh")
            vertex_list = ET.SubElement(mesh, "vertices")
            triangle_list = ET.SubElement(mesh, "triangles")
            vertices, faces = make_mesh(diameter, SIZE / 2 + x * PITCH, SIZE / 2 + y * PITCH)
            for px, py, pz in vertices:
                ET.SubElement(vertex_list, "vertex", x=f"{px:.6f}", y=f"{py:.6f}", z=f"{pz:.6f}")
            for a, b, c in faces:
                ET.SubElement(triangle_list, "triangle", v1=str(a), v2=str(b), v3=str(c))
            ET.SubElement(build, "item", objectid=object_id)

    target = Path(__file__).with_name("r01-fastener-fit-coupons.3mf")
    with ZipFile(target, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>""")
        archive.writestr("_rels/.rels", """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>""")
        archive.writestr("3D/3dmodel.model", ET.tostring(model, encoding="utf-8", xml_declaration=True))
    print(target)


if __name__ == "__main__":
    main()
