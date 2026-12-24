/* =========================================================================================
 * MÔ HÌNH 3D (BIM)
 *
 *  1) Mạng lưới cấp thoát nước thành khối 3D: ống/cống (hình trụ nghiêng theo độ dốc), hố ga (khối hộp/trụ từ đáy ga tới
 *     đỉnh ga), phụ kiện (van, tê, co, trụ cứu hoả...), mối nối tại điểm gãy. Cao độ THẬT lấy từ bảng tính của tuyến
 *     (đáy cống, đáy ga, nền hoàn thiện…) nên bám đúng theo Surface và các tuyến đường (Corridor).
 *     Hiển thị: cùng phép biến đổi cao độ với Surface/Corridor (phóng đại địa hình), nhưng độ sâu chôn ống giữ nguyên thật
 *     (giống cách Corridor hiển thị) — ống nằm dưới mặt đất hiển thị đúng độ sâu.
 *  2) Trích khối Corridor với cao độ THẬT (không phóng đại) để xuất 3DFACE (DXF) và IFC.
 * ========================================================================================= */

let pn3dOn = false, pn3dGroup = null;
const M3D_COLOR = { drainPipe: 0xb0bec5, manhole: 0x78909c, waterPipe: 0x1e88e5, valve: 0x2e7d32, hydrant: 0xd32f2f, fitting: 0xffb300, joint: 0x1565c0, meter: 0x00acc1 };

// ------------------------------------------------------------------------------------------
// 1) Các bộ phận 3D của 1 tuyến (toạ độ cảnh, cao độ THẬT)
// ------------------------------------------------------------------------------------------
/** Trả về danh sách bộ phận: pipe / manhole / fitting / joint. */
function m3dNetParts(net) {
    const C = net.calc || pnCompute(net), P = net.params, drain = net.kind === 'drain', parts = [];
    const wall = P.wall || 0;
    net.pipes.forEach((p, i) => {
        const a = net.nodes[i], b = net.nodes[i + 1], c = C.pipes[i], R = p.dn / 2000;
        parts.push({
            kind: 'pipe', net, index: i, name: `${net.name} — ${drain ? 'cống' : 'ống'} ${i + 1}`,
            a: [a.x, a.y, c.invA + R], b: [b.x, b.y, c.invB + R], R: R + wall, wall, dn: p.dn, material: p.material,
            fin: [C.nodes[i].fin, C.nodes[i + 1].fin], length: c.len, slope: drain ? p.slope : Math.abs(c.slope),
            invA: c.invA, invB: c.invB, color: drain ? M3D_COLOR.drainPipe : M3D_COLOR.waterPipe, silt: c.silt || 0
        });
    });
    net.nodes.forEach((n, i) => {
        if (n.tied) return;   // hố ga / tê dùng chung đã có ở tuyến gốc
        const c = C.nodes[i], pa = net.nodes[Math.max(0, i - 1)], pb = net.nodes[Math.min(net.nodes.length - 1, i + 1)];
        const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
        const adj = net.pipes[Math.min(i, net.pipes.length - 1)] || { dn: P.dn };
        const R = adj.dn / 2000 + wall;
        if (drain) {
            parts.push({ kind: 'manhole', net, index: i, name: n.name, x: n.x, y: n.y, zBottom: c.bottom, zTop: c.top, W: c.mhW, L: c.mhL, T: c.mhT || 0, Wo: c.mhWo || c.mhW, Lo: c.mhLo || c.mhL,
                round: (P.mhShape || 'square') === 'round', angle: ang, fin: c.fin, color: M3D_COLOR.manhole, sump: c.sump,
                invIn: c.invIn, invOut: c.invOut });
        } else if (n.kind === 'fitting' && n.fitting) {
            const zc = c.inv + R, f = n.fitting;
            let spec;
            if (f === 'valve') spec = { shape: 'rect', dx: 0.5, dy: Math.max(0.4, 3 * R), z0: zc - 1.4 * R, h: 2.8 * R, color: M3D_COLOR.valve };
            else if (f === 'tee' || f === 'elbow') spec = { shape: 'circle', r: 1.3 * R, z0: zc - 1.3 * R, h: 2.6 * R, color: M3D_COLOR.fitting };
            else if (f === 'reducer') spec = { shape: 'rect', dx: 0.4, dy: 2.4 * R, z0: zc - 1.2 * R, h: 2.4 * R, color: M3D_COLOR.fitting };
            else if (f === 'cap') spec = { shape: 'rect', dx: 0.1, dy: 2.4 * R, z0: zc - 1.2 * R, h: 2.4 * R, color: M3D_COLOR.fitting };
            else if (f === 'meter') spec = { shape: 'rect', dx: 0.5, dy: 0.35, z0: zc - 0.15, h: 0.35, color: M3D_COLOR.meter };
            else if (f === 'hydrant') spec = { shape: 'circle', r: 0.11, z0: zc, h: Math.max(0.3, c.fin + 0.6 - zc), color: M3D_COLOR.hydrant };
            else spec = { shape: 'circle', r: 0.1, z0: zc, h: Math.max(0.2, c.fin + 0.1 - zc), color: M3D_COLOR.valve }; // xả cặn / xả khí
            parts.push(Object.assign({ kind: 'fitting', net, index: i, name: `${n.name} — ${PN_FITTINGS[f].name}`, type: f, x: n.x, y: n.y, angle: ang, fin: c.fin, dn: adj.dn, label: n.label || PN_FITTINGS[f].label(adj.dn, n.dn2 || adj.dn) }, spec));
        } else if (i > 0 && i < net.nodes.length - 1 && Math.abs(180 - c.angle) > 1) {
            parts.push({ kind: 'joint', net, index: i, name: `${n.name} — mối nối`, x: n.x, y: n.y, z: c.inv + R, R, fin: c.fin, color: M3D_COLOR.joint, dn: adj.dn });
        }
    });
    return parts;
}

// ------------------------------------------------------------------------------------------
// 2) Hiển thị 3D
// ------------------------------------------------------------------------------------------
function m3dDispZ(zReal, fin) { return elevationToDisplayZ(fin) + (zReal - fin); }

function m3dMeshOf(part) {
    // "Nhìn xuyên": ống/hố ga nằm DƯỚI mặt Surface nên vẽ không kiểm tra độ sâu để luôn nhìn thấy
    const mat = new THREE.MeshBasicMaterial({ color: part.color, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthTest: false });
    let mesh;
    if (part.kind === 'pipe') {
        const A = new THREE.Vector3(part.a[0], part.a[1], m3dDispZ(part.a[2], part.fin[0])), B = new THREE.Vector3(part.b[0], part.b[1], m3dDispZ(part.b[2], part.fin[1]));
        const len = A.distanceTo(B);
        if (len < 1e-6) return null;
        const geo = new THREE.CylinderGeometry(part.R, part.R, len, 18, 1, false);
        mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(A).add(B).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    } else if (part.kind === 'manhole') {
        const h = part.zTop - part.zBottom, zTopD = elevationToDisplayZ(part.fin), T = part.T || 0;
        if (T > 1e-9) {   // hố ga có thành: thân rỗng (lòng + thành) trên bản đáy dày bằng thành
            const slab = Math.min(T, h * 0.5), shape = new THREE.Shape(), hole = new THREE.Path();
            if (part.round) { shape.absarc(0, 0, part.Wo / 2, 0, Math.PI * 2, false); hole.absarc(0, 0, part.W / 2, 0, Math.PI * 2, true); }
            else {
                const rect = (sh, l, w) => { sh.moveTo(-l / 2, -w / 2); sh.lineTo(l / 2, -w / 2); sh.lineTo(l / 2, w / 2); sh.lineTo(-l / 2, w / 2); sh.closePath(); };
                rect(shape, part.Lo, part.Wo); rect(hole, part.L, part.W);
            }
            shape.holes.push(hole);
            mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, h - slab), bevelEnabled: false, curveSegments: 24 }), mat);
            mesh.position.set(part.x, part.y, zTopD - h + slab); mesh.rotation.z = part.angle;
            const sl = new THREE.Mesh(part.round ? new THREE.CylinderGeometry(part.Wo / 2, part.Wo / 2, slab, 24).rotateX(Math.PI / 2) : new THREE.BoxGeometry(part.Lo, part.Wo, slab), mat);
            sl.position.set(0, 0, -slab / 2); mesh.add(sl);
        } else {
            const geo = part.round ? new THREE.CylinderGeometry(part.W / 2, part.W / 2, h, 24).rotateX(Math.PI / 2) : new THREE.BoxGeometry(part.L, part.W, h);
            mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(part.x, part.y, zTopD - h / 2);
            mesh.rotation.z = part.angle;
        }
    } else if (part.kind === 'fitting') {
        const base = m3dDispZ(part.z0, part.fin);
        const geo = part.shape === 'circle' ? new THREE.CylinderGeometry(part.r, part.r, part.h, 20).rotateX(Math.PI / 2) : new THREE.BoxGeometry(part.dx, part.dy, part.h);
        mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(part.x, part.y, base + part.h / 2);
        mesh.rotation.z = part.angle;
    } else if (part.kind === 'joint') {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(part.R * 1.02, 16, 12), mat);
        mesh.position.set(part.x, part.y, m3dDispZ(part.z, part.fin));
    } else return null;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 35), new THREE.LineBasicMaterial({ color: 0x102027, depthTest: false }));
    edges.renderOrder = 61; mesh.renderOrder = 60;
    mesh.add(edges);
    mesh.userData.m3d = { net: part.net.id, kind: part.kind, name: part.name };
    return mesh;
}
function pn3dRebuild() {
    if (pn3dGroup) {
        scene.remove(pn3dGroup);
        pn3dGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        pn3dGroup = null;
    }
    if (!pn3dOn) return;
    pn3dGroup = new THREE.Group(); pn3dGroup.name = 'pipe-networks-3d';
    pipeNets.forEach(net => { if (net.nodes.length < 2) return; pnCompute(net); m3dNetParts(net).forEach(p => { const m = m3dMeshOf(p); if (m) pn3dGroup.add(m); }); });
    scene.add(pn3dGroup);
}
function pn3dToggle(on) {
    pn3dOn = on === undefined ? !pn3dOn : !!on;
    pn3dRebuild();
    const b = document.getElementById('tool-pn3d'); if (b) b.classList.toggle('active', pn3dOn);
    setCommandText(pn3dOn ? 'Command: Đã bật mô hình 3D mạng lưới cấp thoát nước (xoay 3D: Shift + chuột giữa; ống nằm dưới mặt Surface đúng độ sâu chôn).' : 'Command: Đã tắt mô hình 3D mạng lưới.');
}

// ------------------------------------------------------------------------------------------
// 3) Khối Corridor / nút giao với cao độ THẬT (để xuất DXF 3DFACE và IFC)
// ------------------------------------------------------------------------------------------
let m3dRealCache = null; // Map(entityId -> { colorInt: [x0,y0,z0, x1,y1,z1, x2,y2,z2, ...] })

function m3dTrisOf(root, inverse) {
    root.updateMatrixWorld(true);
    const groups = new Map(), v = new THREE.Vector3();
    root.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const pa = o.geometry.attributes.position, ca = o.geometry.attributes.color, idx = o.geometry.index;
        const n = idx ? idx.count : pa.count;
        const baseCol = o.material && o.material.color ? o.material.color.getHex() : 0x888888;
        for (let t = 0; t + 2 < n; t += 3) {
            const vi = [0, 1, 2].map(k => idx ? idx.getX(t + k) : t + k);
            let c = baseCol;
            if (ca) { const r = (ca.getX(vi[0]) + ca.getX(vi[1]) + ca.getX(vi[2])) / 3, g = (ca.getY(vi[0]) + ca.getY(vi[1]) + ca.getY(vi[2])) / 3, b = (ca.getZ(vi[0]) + ca.getZ(vi[1]) + ca.getZ(vi[2])) / 3; c = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255); }
            let arr = groups.get(c); if (!arr) groups.set(c, arr = []);
            vi.forEach(i => { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); arr.push(v.x, v.y, inverse ? inverse(v.z) : v.z); });
        }
    });
    return groups;
}
/** Dựng lại Corridor với phóng đại = 1 (cao độ thật), thu khối, rồi trả về trạng thái hiển thị bình thường. */
function m3dPrepareReal() {
    m3dRealCache = new Map();
    const cs = typeof currentSurface !== 'undefined' ? currentSurface : null, st = cs && cs.userData.stats;
    const cors = [], ints = [];
    entities.forEach(e => { if (e.type === 'CORRIDOR') cors.push(e); else if (e.type === 'INTERSECTION') ints.push(e); });
    if (st) cs.userData.stats = Object.assign({}, st, { minZ: 0, exaggeration: 1 });
    try {
        cors.forEach(e => { rebuildCorridor(e); m3dRealCache.set(e.id, m3dTrisOf(e.object)); });
    } finally {
        if (st) cs.userData.stats = st;
        if (st) cors.forEach(e => rebuildCorridor(e));
    }
    // nút giao: nghịch đảo phép phóng đại (xấp xỉ; chính xác khi phóng đại = 1)
    ints.forEach(e => m3dRealCache.set(e.id, m3dTrisOf(e.object, st ? z => z / st.exaggeration + st.minZ : null)));
}
function m3dReleaseReal() { m3dRealCache = null; }

/** Gọi từ expCollect: thêm 3DFACE có màu cho Corridor / nút giao. */
function expMeshFaces(e, L, ab) {
    if (!m3dRealCache) m3dPrepareReal();
    const groups = m3dRealCache.get(e.id);
    if (!groups) return;
    const layer = e.type === 'CORRIDOR' ? 'CORRIDOR' : 'NUT_GIAO';
    groups.forEach((arr, col) => {
        for (let i = 0; i + 8 < arr.length; i += 9) {
            const A = ab(arr[i], arr[i + 1]), B = ab(arr[i + 3], arr[i + 4]), C = ab(arr[i + 6], arr[i + 7]);
            L.push({ t: '3DFACE', layer, color: col, p: [[A[0], A[1], arr[i + 2]], [B[0], B[1], arr[i + 5]], [C[0], C[1], arr[i + 8]], [C[0], C[1], arr[i + 8]]] });
        }
    });
}
