// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The 3D preview: draws a Layout3 with three.js. Orbit with the mouse or one finger, zoom with the wheel or two.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { BraceRef, Clash, DriverRef, Hole3, Layout3, PortRef, Wall } from './layout3d';
import { bodyRadius, ductPanels } from './layout3d';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BAND_COLOURS = [0x6fb6c9, 0x9ccf7a, 0xd9a6e0, 0xf08a6c];
const colour = (band: number): number => BAND_COLOURS[band % BAND_COLOURS.length]!;
/** Anything a driver hits, and the driver itself, is drawn in this. */
const CLASH = 0xe0413a;

interface Rig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  group: THREE.Group;
  /** The view the camera was last framed for; a new view frames again. */
  framed: string | null;
  /** The largest side, m, the camera was last framed for. */
  framedSize: number;
  /** The handle that drags the picked brace along the depth, or the picked port across its baffle. */
  tc: TransformControls;
}

/** A brace or a front port picked in the 3D view: its band, which one (from the front, or in the baffle's order) and which kind. */
export interface Picked {
  band: number;
  k: number;
  /** A face (1.49): `k` is its index in FACES, and the handle moves it in or out. */
  what: 'brace' | 'port' | 'driver' | 'face';
}
/** The faces a box is resized by (1.49), in the order a picked face's `k` counts. */
export const FACES: readonly Wall[] = ['front', 'back', 'top', 'bottom', 'left', 'right'];
/** Which way each face's handle moves it out of the box, in the scene's axes. */
const FACE_OUT: Record<string, [number, number, number]> = { front: [0, 0, 1], back: [0, 0, -1], top: [0, 1, 0], bottom: [0, -1, 0], right: [1, 0, 0], left: [-1, 0, 0] };
/** How far a face's drag moved it out of the box, m (negative: in). */
export const faceOut = (face: Wall, d: { x: number; y: number; z: number }): number => {
  const n = FACE_OUT[face] ?? [0, 0, 0];
  return d.x * n[0] + d.y * n[1] + d.z * n[2];
};
/** What a pickable mesh carries. */
type PickTag = { band: number } & ({ what: 'brace'; ref: BraceRef } | { what: 'port'; ref: PortRef } | { what: 'driver'; ref: DriverRef } | { what: 'face'; ref: { k: number } });
/** Picked: drawn in this. */
const PICKED = 0xffb040;

/** Everything in the group is disposed when the scene is rebuilt. */
function disposeGroup(g: THREE.Group): void {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    }
  });
  g.clear();
}

/** A plate w x h x t centred on the origin (thin along z) with the holes cut through it. */
function plate(w: number, h: number, t: number, holes: Hole3[]): THREE.BufferGeometry {
  return outlinePlate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], t, holes);
}

/** A plate of any outline (corners in order, relative to the centre of its bounding rectangle), t thick, with the holes cut through it. */
function outlinePlate(outline: [number, number][], t: number, holes: Hole3[]): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  for (const o of holes) {
    const p = new THREE.Path();
    if (o.shape === 'rect') {
      const a = o.w! / 2;
      const b = o.h! / 2;
      p.moveTo(o.u - a, o.v - b);
      p.lineTo(o.u + a, o.v - b);
      p.lineTo(o.u + a, o.v + b);
      p.lineTo(o.u - a, o.v + b);
      p.closePath();
    } else p.absarc(o.u, o.v, o.radius, 0, Math.PI * 2, false);
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 32 });
  geo.translate(0, 0, -t / 2);
  return geo;
}

interface Look {
  explode: number;
  transparent: boolean;
  speakers: boolean;
  clashes: readonly Clash[];
  /** Walls left out, so you can see inside. */
  hidden: ReadonlySet<Wall>;
  /** Frames the camera again when it changes (the view picked). */
  frameKey: string;
  picked: Picked | null;
}

/** Whether the largest side changed enough since the last framing for the camera to follow: small edits and drags leave it alone. */
export const sizeJumped = (framed: number, now: number): boolean => now > framed * 1.5 || now < framed / 1.5;

function build(rig: Rig, layout: Layout3, { explode, transparent, speakers, clashes, hidden, frameKey, picked }: Look): void {
  rig.tc.detach();
  disposeGroup(rig.group);
  let pickedMesh: THREE.Object3D | null = null;
  let pickedTag: PickTag | null = null;
  const isPicked = (band: number, what: Picked['what'], r?: { k: number }): boolean => !!r && !!picked && picked.what === what && picked.band === band && picked.k === r.k;
  const braceTag = (band: number, ref?: BraceRef): PickTag | undefined => (ref ? { band, what: 'brace', ref } : undefined);
  const hit = (list: Clash['target']['list'], i: number): boolean => clashes.some((c) => (c.target.list === list && c.target.i === i) || (list === 'drivers' && c.driver === i));
  const [w, h, d] = layout.extent;
  const centre = new THREE.Vector3(w / 2, h / 2, -d / 2);
  const edge = new THREE.LineBasicMaterial({ color: 0x1a1a19 });
  // a picked face (1.49): the first wall of that band and part is drawn picked, and the handle sits at its middle
  const face = picked?.what === 'face' ? FACES[picked.k] : undefined;
  let faceAt: THREE.Vector3 | null = null;
  const isFace = (band: number, part?: Wall): boolean => !!face && !faceAt && part === face && band === picked!.band;
  const addMesh = (geo: THREE.BufferGeometry, col: number, opacity: number, at: THREE.Vector3, tilt = 0, part?: Wall, tag?: PickTag, quat?: THREE.Quaternion, band?: number): void => {
    const mat = new THREE.MeshStandardMaterial({ color: col, transparent: opacity < 1, opacity, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    if (part) mesh.userData.part = part;
    if (part && band !== undefined) mesh.userData.band = band;
    if (tag) mesh.userData.pick = tag;
    if (tag && isPicked(tag.band, tag.what, tag.ref)) {
      pickedMesh = mesh;
      pickedTag = tag;
    }
    mesh.position.copy(at);
    mesh.rotation.x = tilt;
    if (quat) mesh.quaternion.copy(quat);
    rig.group.add(mesh);
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge.clone());
    lines.position.copy(at);
    lines.rotation.x = tilt;
    if (quat) lines.quaternion.copy(quat);
    rig.group.add(lines);
  };
  const opacity = transparent ? 0.35 : 1;

  layout.boxes.forEach((b, bi) => {
    const o = new THREE.Vector3(...b.origin);
    const c = new THREE.Vector3(...b.center);
    c.add(c.clone().sub(o).multiplyScalar(explode));
    if (b.part && hidden.has(b.part)) return;
    let geo: THREE.BufferGeometry;
    if (b.holes?.length && b.holeAxis === 'y') {
      // the baffle is the bottom panel: draw the plate in x-y with v running along -z, then lay it flat
      geo = plate(b.size[0], b.size[2], b.size[1], b.holes.map((o) => ({ ...o, v: -o.v })));
      geo.rotateX(-Math.PI / 2);
    } else if (b.holes?.length && b.holeAxis === 'x') {
      // a side panel (1.46): draw the plate with u along x, then turn it so u runs along z and it is thin along x
      geo = plate(b.size[2], b.size[1], b.size[0], b.holes);
      geo.rotateY(-Math.PI / 2);
    } else if (b.holes?.length) geo = plate(b.size[0], b.size[1], b.size[2], b.holes);
    else if (b.round) geo = new THREE.CylinderGeometry(b.size[1] / 2, b.size[1] / 2, b.size[0], 20).rotateZ(Math.PI / 2); // a dowel along x (1.33)
    else geo = new THREE.BoxGeometry(...b.size);
    const faceHere = isFace(b.band, b.part);
    if (faceHere) faceAt = c.clone();
    addMesh(geo, hit('boxes', bi) ? CLASH : faceHere || isPicked(b.band, 'brace', b.brace) ? PICKED : b.kind === 'brace' ? 0xc9a36b : colour(b.band), b.kind === 'panel' ? opacity : 0.9, c, b.tilt ?? 0, b.part, braceTag(b.band, b.brace), undefined, b.band);
  });
  for (const [qi, q] of layout.prisms.entries()) {
    if (q.part && hidden.has(q.part)) continue;
    const faceHere = isFace(q.band, q.part);
    const colourOf = hit('prisms', qi) ? CLASH : faceHere || isPicked(q.band, 'brace', q.brace) ? PICKED : q.kind === 'brace' ? 0xc9a36b : q.kind === 'horn' ? 0xe8e4da : colour(q.band);
    const opacityOf = q.kind === 'brace' || q.kind === 'horn' ? 0.9 : opacity;
    // eight corners: the throat quad then the mouth quad, each in order bottom-left, bottom-right, top-right, top-left
    const p = q.points.flat();
    const idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
    // the exploded view moves a prism away from the centre of its cabinet, by the way its own centre lies from it (as the boxes do)
    const off = new THREE.Vector3();
    if (q.origin) {
      const mid = new THREE.Vector3();
      for (const pt of q.points) mid.add(new THREE.Vector3(...pt));
      mid.divideScalar(q.points.length);
      off.copy(mid.clone().sub(new THREE.Vector3(...q.origin)).multiplyScalar(explode));
    }
    if (faceHere) faceAt = q.points.reduce((a, pt) => a.add(new THREE.Vector3(...pt)), new THREE.Vector3()).divideScalar(q.points.length).add(off);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (q.holes?.length) {
      // a holed plate on the face's own axes (x along the bottom edge, y up, z out of the face): the wedge's sloping baffle, a tower's trapezoid
      // front, a tower's trapezoid brace. The outline is the face's four corners; u and v of a hole run from the face's bottom left corner.
      const [a0, a1, a2, a3, b0] = q.points.map((pt) => new THREE.Vector3(...pt)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const exn = a1.clone().sub(a0).normalize();
      const ezn = exn.clone().cross(a3.clone().sub(a0).normalize()).normalize();
      const eyn = ezn.clone().cross(exn);
      const thick = b0.clone().sub(a0).length();
      const corner = [a0, a1, a2, a3].map((pt) => [pt.clone().sub(a0).dot(exn), pt.clone().sub(a0).dot(eyn)] as [number, number]);
      const bw = Math.max(...corner.map((c) => c[0]));
      const bh = Math.max(...corner.map((c) => c[1]));
      const pg = outlinePlate(corner.map(([x, y]) => [x - bw / 2, y - bh / 2] as [number, number]), thick, q.holes.map((o) => ({ ...o, u: o.u - bw / 2, v: o.v - bh / 2 })));
      const mid = a0.clone().addScaledVector(exn, bw / 2).addScaledVector(eyn, bh / 2).addScaledVector(ezn, -thick / 2);
      pg.applyMatrix4(new THREE.Matrix4().makeBasis(exn, eyn, ezn).setPosition(mid));
      addMesh(pg, colourOf, opacityOf, off.clone(), 0, q.part, braceTag(q.band, q.brace), undefined, q.band);
      continue;
    }
    addMesh(geo, colourOf, opacityOf, off.clone(), 0, q.part, braceTag(q.band, q.brace), undefined, q.band);
  }
  for (const [ti, t] of layout.tubes.entries()) {
    const up = t.axis === 'y';
    let geo: THREE.BufferGeometry;
    if (t.rect) {
      // a rectangular or slot port: its panels as an open duct along its length (z, or y when the baffle faces down), as cut (1.29)
      geo = mergeGeometries(ductPanels(t).map((p) => new THREE.BoxGeometry(...p.size).translate(...p.off)));
    } else {
      geo = new THREE.CylinderGeometry(t.radius, t.radius, t.length, 24, 1, true);
      if (!up) geo.rotateX(Math.PI / 2); // along z
    }
    // a tilted tube (1.30) runs along -z turned about x: its middle is half its length along that direction
    const tl = t.tilt ?? 0;
    let at = up ? new THREE.Vector3(t.center[0], t.center[1] + t.length / 2, t.center[2]) : new THREE.Vector3(t.center[0], t.center[1] + Math.sin(tl) * (t.length / 2) * (t.forward ? -1 : 1), t.center[2] + (t.forward ? 1 : -1) * Math.cos(tl) * (t.length / 2));
    // a port on any other wall (1.47): built along local -z, turned so -z runs along its direction and x across its opening
    let quat: THREE.Quaternion | undefined;
    if (t.dir && t.across) {
      const dir = new THREE.Vector3(...t.dir);
      const x = new THREE.Vector3(...t.across);
      const z = dir.clone().negate();
      quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
      at = new THREE.Vector3(...t.center).addScaledVector(dir, t.length / 2);
    }
    const tag: PickTag | undefined = t.port ? { band: t.band, what: 'port', ref: t.port } : undefined;
    addMesh(geo, hit('tubes', ti) ? CLASH : isPicked(t.band, 'port', t.port) ? PICKED : 0xd8d6d0, 0.9, at, tl, undefined, tag, quat);
    if (tag && t.port && isPicked(t.band, 'port', t.port)) {
      // the handle sits on the port's opening, its arrows across and down the port's wall (1.47), whichever way that wall faces
      const eu = new THREE.Vector3(...t.port.eu);
      const n = new THREE.Vector3(...t.port.ev).cross(eu);
      const handle = new THREE.Object3D();
      handle.position.set(...t.center);
      handle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(eu, n.clone().cross(eu), n));
      handle.userData.pick = tag;
      rig.group.add(handle);
      pickedMesh = handle;
      pickedTag = tag;
    }
  }
  if (speakers) {
    // each driver: a flange ring, a cone dish narrowing away from the flange and a motor behind it, along the driver's direction
    const flange = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.6 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1b, roughness: 0.9, side: THREE.DoubleSide });
    const motorMat = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.5, metalness: 0.4 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xb4b8bc, roughness: 0.4, metalness: 0.5 });
    const clashMat = new THREE.MeshStandardMaterial({ color: CLASH, roughness: 0.6 });
    layout.drivers.forEach((dr, di) => {
      const r = dr.radius;
      const g = new THREE.Group();
      const m = dr.mount;
      if (m) {
        // drawn to its own size: the flange ring on the baffle face (outside diameter, flange thickness), the basket narrowing from
        // the cut-out to the motor by half the depth, the cone dish inside it, the motor to the full depth. A driver whose size is
        // estimated keeps the plain grey frame; a database driver with its own numbers gets a silver one; a clashing one is red.
        const bad = hit('drivers', di);
        const ring = new THREE.Shape();
        ring.absarc(0, 0, m.outsideM / 2, 0, Math.PI * 2, false);
        const inner = new THREE.Path();
        inner.absarc(0, 0, (m.cutoutM / 2) * 0.9, 0, Math.PI * 2, true);
        ring.holes.push(inner);
        g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: m.flangeM, bevelEnabled: false, curveSegments: 40 }), bad ? clashMat : m.estimated ? flange : frameMat));
        const basketEnd = 0.5 * m.depthM;
        const basket = new THREE.CylinderGeometry(bodyRadius(m, basketEnd), bodyRadius(m, 0), basketEnd, 32, 1, true);
        basket.rotateX(-Math.PI / 2);
        basket.translate(0, 0, -basketEnd / 2);
        g.add(new THREE.Mesh(basket, bad ? clashMat : m.estimated ? flange : frameMat));
        const dish = new THREE.CylinderGeometry((m.cutoutM / 2) * 0.3, (m.cutoutM / 2) * 0.88, 0.3 * m.depthM, 32, 1, true);
        dish.rotateX(-Math.PI / 2);
        dish.translate(0, 0, -0.15 * m.depthM);
        g.add(new THREE.Mesh(dish, coneMat));
        const motorLen = m.depthM - basketEnd;
        const motor = new THREE.CylinderGeometry(m.motorM / 2, m.motorM / 2, motorLen, 32);
        motor.rotateX(-Math.PI / 2);
        motor.translate(0, 0, -basketEnd - motorLen / 2);
        g.add(new THREE.Mesh(motor, bad ? clashMat : motorMat));
      } else {
        g.add(new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, r * 0.06, 8, 40), flange));
        const coneGeo = new THREE.CylinderGeometry(r * 0.28, r * 0.9, r * 0.5, 32, 1, true);
        coneGeo.rotateX(-Math.PI / 2); // wide end at the flange, narrow end away from it (towards local -z)
        coneGeo.translate(0, 0, -r * 0.25);
        g.add(new THREE.Mesh(coneGeo, coneMat));
        const motorGeo = new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.55, 24);
        motorGeo.rotateX(-Math.PI / 2);
        motorGeo.translate(0, 0, -r * 0.5 - r * 0.275);
        g.add(new THREE.Mesh(motorGeo, motorMat));
      }
      g.position.set(...dr.flange);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(...dr.dir).normalize());
      rig.group.add(g);
    });
  }
  for (const dsc of layout.discs) {
    // the installed driver stands in for the hole marker; a movable one keeps an unseen marker to be picked and dragged by (1.46)
    if (speakers && dsc.kind === 'driver' && !dsc.driver) continue;
    if (dsc.part && hidden.has(dsc.part)) continue;
    const ghost = speakers && dsc.kind === 'driver';
    // the holes are cut in the plates now: mark each with an amber (driver) or blue (port) rim round it
    const rim = new THREE.Shape();
    const hole = new THREE.Path();
    if (dsc.shape === 'rect') {
      const a = dsc.w! / 2;
      const b = dsc.h! / 2;
      const m = 0.012;
      rim.moveTo(-a - m, -b - m); rim.lineTo(a + m, -b - m); rim.lineTo(a + m, b + m); rim.lineTo(-a - m, b + m); rim.closePath();
      hole.moveTo(-a, -b); hole.lineTo(a, -b); hole.lineTo(a, b); hole.lineTo(-a, b); hole.closePath();
    } else {
      rim.absarc(0, 0, dsc.radius * 1.08, 0, Math.PI * 2, false);
      hole.absarc(0, 0, dsc.radius, 0, Math.PI * 2, false);
    }
    rim.holes.push(hole);
    const place = (mesh: THREE.Mesh): void => {
      mesh.position.set(...dsc.center);
      if (dsc.normal && dsc.across) {
        // laid on its wall: x across it, z out of it
        const n = new THREE.Vector3(...dsc.normal);
        const u = new THREE.Vector3(...dsc.across);
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, n.clone().cross(u), n));
      } else {
        mesh.rotation.x = dsc.tilt ?? 0;
        mesh.rotation.y = dsc.rotY ?? 0;
      }
      rig.group.add(mesh);
    };
    if (!ghost) place(new THREE.Mesh(new THREE.ShapeGeometry(rim, 48), new THREE.MeshBasicMaterial({ color: dsc.kind === 'port' ? 0x6fb6c9 : 0xffb040, side: THREE.DoubleSide })));
    // a movable driver (1.46): a whole disc over its hole to click and drag it by, unseen until picked
    if (dsc.driver) {
      const tag: PickTag = { band: dsc.band, what: 'driver', ref: dsc.driver };
      const on = isPicked(tag.band, 'driver', tag.ref);
      const disc = new THREE.Shape();
      disc.absarc(0, 0, dsc.radius, 0, Math.PI * 2, false);
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(disc, 48), new THREE.MeshBasicMaterial({ color: PICKED, side: THREE.DoubleSide, transparent: true, opacity: on ? 0.6 : 0, depthWrite: false }));
      mesh.userData.pick = tag;
      place(mesh);
      if (on) {
        pickedMesh = mesh;
        pickedTag = tag;
      }
    }
  }
  edge.dispose();
  // the handle: a brace along the depth; a driver (1.46) or a port (1.47) across its own wall, whichever way the wall faces (a slot along
  // a wall one way only)
  // a picked face: one arrow, along the axis the face moves on
  const fa = faceAt as THREE.Vector3 | null;
  if (face && fa && picked) {
    const handle = new THREE.Object3D();
    handle.position.copy(fa);
    handle.userData.pick = { band: picked.band, what: 'face', ref: { k: picked.k } } satisfies PickTag;
    rig.group.add(handle);
    const n = FACE_OUT[face]!;
    rig.tc.space = 'world';
    rig.tc.showX = n[0] !== 0;
    rig.tc.showY = n[1] !== 0;
    rig.tc.showZ = n[2] !== 0;
    rig.tc.attach(handle);
  }
  const tag = pickedTag as PickTag | null;
  if (pickedMesh && tag && (tag.what !== 'driver' || tag.ref.walls.length > 0)) {
    rig.tc.space = tag.what === 'brace' ? 'world' : 'local';
    rig.tc.showZ = tag.what === 'brace';
    rig.tc.showX = tag.what === 'driver' || (tag.what === 'port' && tag.ref.slide !== 'y');
    rig.tc.showY = tag.what === 'driver' || (tag.what === 'port' && tag.ref.slide !== 'x');
    rig.tc.attach(pickedMesh);
  }
  const r = Math.max(w, h, d, 0.3);
  const target = new THREE.Vector3(centre.x, centre.y, -d / 2);
  if (rig.framed !== frameKey) {
    rig.camera.position.set(centre.x + r * 1.3, centre.y + r * 0.9, r * 1.9 + 0.2);
  } else if (sizeJumped(rig.framedSize, r)) {
    // a much bigger or smaller box in the same view (a starting point loaded): keep the orbit angle, scale the distance
    rig.camera.position.sub(rig.controls.target).multiplyScalar(r / rig.framedSize).add(target);
  } else return;
  rig.controls.target.copy(target);
  rig.controls.update();
  rig.framed = frameKey;
  rig.framedSize = r;
}

const NO_WALLS: ReadonlySet<Wall> = new Set();

export function Scene3D({
  layout,
  explode,
  transparent,
  speakers,
  clashes = [],
  hidden = NO_WALLS,
  frameKey = '',
  onPickWall,
  picked = null,
  onPick,
  onMove,
}: {
  layout: Layout3;
  explode: number;
  transparent: boolean;
  speakers: boolean;
  clashes?: readonly Clash[];
  hidden?: ReadonlySet<Wall>;
  frameKey?: string;
  /** A click (not a drag) on a wall, and the band it belongs to. */
  onPickWall?: (w: Wall, band: number) => void;
  /** The brace or port drawn picked, with the drag handle on it. */
  picked?: Picked | null;
  /** A click on a brace or a front port (when they can be moved), or on nothing (null). */
  onPick?: (p: Picked | null) => void;
  /** The picked one dragged: how far it moved, m, in the scene's axes (x right, y up, z towards the front). */
  onMove?: (p: Picked, d: { x: number; y: number; z: number }) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const pick = useRef(onPickWall);
  pick.current = onPickWall;
  const pickOne = useRef(onPick);
  pickOne.current = onPick;
  const moveOne = useRef(onMove);
  moveOne.current = onMove;
  const seeThrough = useRef(transparent);
  seeThrough.current = transparent;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      el.textContent = 'This browser cannot show the 3D view (WebGL is unavailable).';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x0c0d0c);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const group = new THREE.Group();
    scene.add(group);
    // the drag handle: the depth (z) arrow only, 5 mm steps; the orbit stops while it is dragged, and the move is handed over on release
    const tc = new TransformControls(camera, renderer.domElement);
    tc.showX = false;
    tc.showY = false;
    tc.space = 'world';
    tc.setTranslationSnap(0.005);
    tc.setSize(1.2);
    scene.add(tc.getHelper());
    const start = new THREE.Vector3();
    tc.addEventListener('dragging-changed', (e) => {
      controls.enabled = !e.value;
      const obj = tc.object;
      if (!obj) return;
      if (e.value) start.copy(obj.position);
      else {
        const tag = obj.userData.pick as PickTag | undefined;
        const d = obj.position.clone().sub(start);
        if (tag && d.length() > 1e-6) moveOne.current?.({ band: tag.band, k: tag.ref.k, what: tag.what }, { x: d.x, y: d.y, z: d.z });
      }
    });
    const r: Rig = { renderer, scene, camera, controls, group, framed: null, framedSize: 0, tc };
    rig.current = r;

    // a click that did not orbit picks the nearest wall under the pointer
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    // a press on the drag handle is the handle's, not a click on what lies under it
    const onDown = (e: PointerEvent): void => void (down = tc.axis ? null : { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent): void => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const box = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera);
      const hits = ray.intersectObjects(group.children, false).filter((h) => h.object instanceof THREE.Mesh);
      // see-through walls let a brace or port behind them be picked
      const one = pickOne.current ? hits.find((h) => h.object.userData.pick) : undefined;
      const hit = one && (seeThrough.current || one === hits[0]) ? one : hits[0];
      const tag = hit?.object.userData.pick as PickTag | undefined;
      if (tag && pickOne.current) return pickOne.current({ band: tag.band, k: tag.ref.k, what: tag.what });
      const part = hit?.object.userData.part as Wall | undefined;
      if (part && pick.current) return pick.current(part, (hit!.object.userData.band as number | undefined) ?? 0);
      if (!hit) pickOne.current?.(null);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const resize = (): void => {
      const w = Math.max(el.clientWidth, 1);
      const h = Math.max(el.clientHeight, 1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let frame = 0;
    const loop = (): void => {
      frame = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      tc.dispose();
      controls.dispose();
      disposeGroup(group);
      renderer.dispose();
      renderer.domElement.remove();
      rig.current = null;
    };
  }, []);

  useEffect(() => {
    if (rig.current) build(rig.current, layout, { explode, transparent, speakers, clashes, hidden, frameKey, picked });
  }, [layout, explode, transparent, speakers, clashes, hidden, frameKey, picked]);

  return <div ref={host} className="scene3d" role="img" aria-label="3D preview of the cabinets. Drag to orbit, scroll to zoom." />;
}
