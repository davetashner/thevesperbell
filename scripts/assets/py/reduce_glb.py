# Headless Blender step of `pnpm asset:gen-model` (mw-e37.436): a raw image-to-3D mesh (hundreds of
# thousands of triangles, vertex colours or a texture) in, a game-budget GLB out (style bible §13.2).
#
#   blender --background --factory-startup --python scripts/assets/py/reduce_glb.py -- \
#       <raw.glb or .obj> <out.glb> --tris N [--texture 512] [--height M]
#
# 1. Import, join every mesh into one high-poly object, centre it on X/Z with its base at Y = 0, and
#    scale it to --height metres when given.
# 2. Copy it, merge duplicate vertices, then collapse-decimate the copy to at most --tris triangles.
# 3. Unwrap the copy (Smart UV Project) and bake the high mesh's base colour (its texture or vertex
#    colours) onto one --texture² image with Cycles, selected-to-active.
# 4. Export only the low mesh with one matte material (roughness 1, metallic 0) as GLB.
# The last stdout line is JSON: {"inputTriangles", "outputTriangles", "texture", "size"}.
import json
import math
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector


def parse(argv):
    args = argv[argv.index('--') + 1:] if '--' in argv else []
    if len(args) < 2:
        raise SystemExit('usage: reduce_glb.py -- <raw.glb> <out.glb> --tris N [--texture 512] [--height M]')
    opts = {'raw': args[0], 'out': args[1], 'tris': None, 'texture': 512, 'height': None}
    rest = args[2:]
    for i in range(0, len(rest), 2):
        key, value = rest[i].lstrip('-'), rest[i + 1]
        opts[key] = float(value) if key == 'height' else int(value)
    if opts['tris'] is None or opts['tris'] < 4:
        raise SystemExit('--tris N (at least 4) is required')
    return opts


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def import_high(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if path.lower().endswith('.obj'):
        # Hunyuan's textured OBJ is Y-up like glTF.
        bpy.ops.wm.obj_import(filepath=path, forward_axis='NEGATIVE_Z', up_axis='Y')
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        raise SystemExit(f'{path}: no meshes')
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    # Drop parents (the importer's root nodes) but keep their transforms, then bake them in.
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o is not high:
            bpy.data.objects.remove(o, do_unlink=True)
    high.name = 'high'
    return high


def normalise(obj, height):
    corners = [Vector(c) for c in obj.bound_box]
    lo = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
    hi = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
    # Blender is Z-up (the glTF importer converts); base on Z = 0, centred on X/Y.
    shift = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    scale = 1.0 if height is None or hi.z - lo.z <= 0 else height / (hi.z - lo.z)
    obj.data.transform(Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation(shift))
    obj.data.update()
    return (hi - lo) * scale


def ensure_colour_material(high):
    """Wire vertex colours into Base Color where no texture drives it, so the bake sees them."""
    mesh = high.data
    colour = mesh.color_attributes.active_color or (mesh.color_attributes[0] if mesh.color_attributes else None)
    if not mesh.materials:
        mesh.materials.append(bpy.data.materials.new('high'))
    for mat in mesh.materials:
        if mat is None:
            continue
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            bsdf = nodes.new('ShaderNodeBsdfPrincipled')
            out = next((n for n in nodes if n.type == 'OUTPUT_MATERIAL'), None) or nodes.new('ShaderNodeOutputMaterial')
            links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
        base = bsdf.inputs['Base Color']
        if not base.is_linked and colour is not None:
            node = nodes.new('ShaderNodeVertexColor')
            node.layer_name = colour.name
            links.new(node.outputs['Color'], base)


def decimate(low, target):
    bm = bmesh.new()
    bm.from_mesh(low.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5 * max(low.dimensions))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(low.data)
    bm.free()
    bpy.context.view_layer.objects.active = low
    for _ in range(4):
        count = triangles(low)
        if count <= target:
            break
        mod = low.modifiers.new('decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.use_collapse_triangulate = True
        mod.ratio = max(0.0001, target / count * 0.98)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return triangles(low)


def unwrap_and_bake(high, low, size, extent):
    for layer in list(low.data.uv_layers):
        low.data.uv_layers.remove(layer)
    low.data.uv_layers.new(name='UVMap')
    low.data.materials.clear()
    for layer in list(low.data.color_attributes):
        low.data.color_attributes.remove(layer)
    bpy.ops.object.select_all(action='DESELECT')
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Hard edges above 40°: a decimated rim smoothed across 90° shades as dark spikes.
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))

    image =bpy.data.images.new('baked', width=size, height=size, alpha=False)
    mat = bpy.data.materials.new('baked')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = 1.0
    bsdf.inputs['Metallic'].default_value = 0.0
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nodes.active = tex
    low.data.materials.append(mat)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        scene.cycles.device = 'GPU'
    except Exception:  # noqa: BLE001 - CPU bake is fine, only slower
        scene.cycles.device = 'CPU'
    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.cage_extrusion = 0.03 * extent
    bake.max_ray_distance = 0.2 * extent
    bake.margin = 8
    high.hide_render = False
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    image.pack()


def main():
    opts = parse(sys.argv)
    high = import_high(opts['raw'])
    size = normalise(high, opts['height'])
    ensure_colour_material(high)
    input_tris = triangles(high)
    low = high.copy()
    low.data = high.data.copy()
    low.name = 'low'
    bpy.context.scene.collection.objects.link(low)
    output_tris = decimate(low, opts['tris'])
    unwrap_and_bake(high, low, opts['texture'], max(size))
    bpy.data.objects.remove(high, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    low.select_set(True)
    bpy.ops.export_scene.gltf(filepath=opts['out'], export_format='GLB', use_selection=True,
                              export_image_format='JPEG', export_yup=True)
    print(json.dumps({'inputTriangles': input_tris, 'outputTriangles': output_tris,
                      'texture': opts['texture'], 'size': [round(v, 3) for v in size]}))


main()
