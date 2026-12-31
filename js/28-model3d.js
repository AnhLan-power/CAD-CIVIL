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
/** Ống nhánh (tuyến cấp nước khác) đấu vào nút `node`: { dn, ang (hướng nhánh trên mặt bằng), material } hoặc null. */
function m3dBranchOf(node) {
    let r = null;
    pipeNets.forEach(q => {
        if (q.kind !== 'water' || q.nodes.length < 2) return;
        if (q.tieStart && q.tieStart.nodeId === node.id) { const nx = q.nodes[1]; r = { dn: q.pipes[0].dn, material: q.pipes[0].material, ang: Math.atan2(nx.y - node.y, nx.x - node.x) }; }
        if (q.tieEnd && q.tieEnd.nodeId === node.id) { const nx = q.nodes[q.nodes.length - 2]; r = { dn: q.pipes[q.pipes.length - 1].dn, material: q.pipes[q.pipes.length - 1].material, ang: Math.atan2(nx.y - node.y, nx.x - node.x) }; }
    });
    return r;
}
/** Độ cắt ống nhánh tại tê dùng chung: theo vật liệu THỰC của tê ở tuyến gốc (gang có bích → dày bích; nhựa → măng sông). */
function m3dTeeBranchTrim(tiedNode, dnBranch) {
    let main = null, mnet = null;
    pipeNets.forEach(q => q.nodes.forEach(nd => { if (nd.id === tiedNode.tieOf) { main = nd; mnet = q; } }));
    const pipe = mnet ? mnet.pipes[Math.min(mnet.nodes.indexOf(main), mnet.pipes.length - 1)] : null;
    const mat = (main && main.fmat) || (typeof wbqDefaultMaterial === 'function' ? wbqDefaultMaterial('tee', pipe ? pipe.material : '') : 'Gang');
    return fmBranchTrim(dnBranch, mat);
}
/** Trả về danh sách bộ phận: pipe / manhole / fitting (kèm mô hình chi tiết `model`). Ống được cắt bớt ở chỗ phụ kiện. */
function m3dNetParts(net) {
    const C = net.calc || pnCompute(net), P = net.params, drain = net.kind === 'drain', parts = [], N = net.nodes.length;
    const wall = P.wall || 0, models = new Map();
    // ---- 1) mô hình phụ kiện từng nút (cấp nước) để biết phần ống phải cắt ----
    if (!drain) net.nodes.forEach((n, i) => {
        if (n.tied) return;                                           // nút đấu nối: phụ kiện (tê) do tuyến gốc dựng
        const c = C.nodes[i], inP = net.pipes[Math.max(0, i - 1)], outP = net.pipes[Math.min(i, net.pipes.length - 1)];
        const prev = net.nodes[i - 1], next = net.nodes[i + 1];
        const aIn = prev ? Math.atan2(n.y - prev.y, n.x - prev.x) : (next ? Math.atan2(next.y - n.y, next.x - n.x) : 0);
        const aOut = next ? Math.atan2(next.y - n.y, next.x - n.x) : aIn, defl = fmWrap(aOut - aIn), dev = Math.abs(defl) * 180 / Math.PI;
        const f = n.kind === 'fitting' ? n.fitting : null;
        let type = f, bend = false;
        if (!f || f === 'elbow') {
            if (i > 0 && i < N - 1 && dev >= 1) { type = dev >= 5 ? 'elbow' : 'coupling'; bend = !f; } else if (f === 'elbow') type = 'coupling'; else return;
        }
        const dnIn = inP ? inP.dn : P.dn, pm = (inP && inP.material) || P.material, R = dnIn / 2000 + wall, zc = c.inv + R;
        const mat = n.fmat || (typeof wbqDefaultMaterial === 'function' ? wbqDefaultMaterial(type === 'coupling' ? 'elbow' : type, pm) : 'Gang'), st = fmMaterialStyle(mat);
        const br = type === 'tee' ? m3dBranchOf(n) : null;
        const S = { dn: dnIn, dn2: n.dn2 || (br && br.dn) || undefined, dnOut: outP ? outP.dn : dnIn, flanged: st.flanged, bodyColor: st.bodyColor, wall, gz: c.fin - zc, defl,
            brAng: br ? fmWrap(br.ang - aIn) : Math.PI / 2, facing: i === 0 ? -1 : 1, first: i === 0, last: i === N - 1 };
        const model = fmModel(type, S);
        models.set(i, { type, model, bend, x: n.x, y: n.y, zc, angle: aIn, fin: c.fin, dn: dnIn, material: mat, node: n, S });
    });
    // ---- 2) ống (cắt bớt hai đầu tại phụ kiện / điểm đấu nhánh) ----
    net.pipes.forEach((p, i) => {
        const a = net.nodes[i], b = net.nodes[i + 1], c = C.pipes[i], R = p.dn / 2000;
        const A3 = new THREE.Vector3(a.x, a.y, c.invA + R), B3 = new THREE.Vector3(b.x, b.y, c.invB + R), u = B3.clone().sub(A3), L3 = u.length();
        u.normalize();
        const tr = (idx, node, side) => { const m = models.get(idx); if (m) return side === 'out' ? m.model.trimB : m.model.trimA; if (!drain && node.tied) return m3dTeeBranchTrim(node, p.dn); return 0; };
        let tS = tr(i, a, 'out'), tE = tr(i + 1, b, 'in');
        if (tS + tE > L3 * 0.9) { const k = L3 * 0.9 / (tS + tE); tS *= k; tE *= k; }
        const A2 = A3.clone().addScaledVector(u, tS), B2 = B3.clone().addScaledVector(u, -tE);
        parts.push({
            kind: 'pipe', net, index: i, name: `${net.name} — ${drain ? 'cống' : 'ống'} ${i + 1}`,
            a: [A2.x, A2.y, A2.z], b: [B2.x, B2.y, B2.z], R: R + wall, wall, dn: p.dn, material: p.material,
            fin: [C.nodes[i].fin, C.nodes[i + 1].fin], length: c.len, slope: drain ? p.slope : Math.abs(c.slope),
            invA: c.invA, invB: c.invB, color: drain ? M3D_COLOR.drainPipe : M3D_COLOR.waterPipe, silt: c.silt || 0, trimA: tS, trimB: tE
        });
    });
    // ---- 3) hố ga (thoát nước) và phụ kiện (cấp nước) ----
    net.nodes.forEach((n, i) => {
        if (n.tied) return;   // hố ga / tê dùng chung đã có ở tuyến gốc
        const c = C.nodes[i], pa = net.nodes[Math.max(0, i - 1)], pb = net.nodes[Math.min(net.nodes.length - 1, i + 1)];
        const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
        if (drain) {
            parts.push({ kind: 'manhole', net, index: i, name: n.name, x: n.x, y: n.y, zBottom: c.bottom, zTop: c.top, W: c.mhW, L: c.mhL, T: c.mhT || 0, Wo: c.mhWo || c.mhW, Lo: c.mhLo || c.mhL,
                round: (P.mhShape || 'square') === 'round', angle: ang, fin: c.fin, color: M3D_COLOR.manhole, sump: c.sump,
                invIn: c.invIn, invOut: c.invOut });
        } else if (models.has(i)) {
            const m = models.get(i), f = m.type, nm = f === 'elbow' ? 'Co' : (f === 'coupling' ? 'Măng sông' : (PN_FITTINGS[f] ? PN_FITTINGS[f].name : f));
            parts.push({ kind: 'fitting', net, index: i, name: `${n.name} — ${nm}`, type: f, bend: m.bend, model: m.model, x: m.x, y: m.y, zc: m.zc, angle: m.angle, fin: m.fin, dn: m.dn, material: m.material,
                label: n.label || (PN_FITTINGS[n.fitting] ? PN_FITTINGS[n.fitting].label(m.dn, n.dn2 || m.dn) : ''), defl: m.S.defl, dn2: m.S.dn2, color: M3D_COLOR.fitting });
        }
    });
    return parts;
}

// ------------------------------------------------------------------------------------------
// 2) Hiển thị 3D: tô bóng sẵn vào màu đỉnh (không cần đèn), vẽ "nhìn xuyên mặt đất" bằng lượt vẽ thứ hai có xoá độ sâu
// ------------------------------------------------------------------------------------------
function m3dDispZ(zReal, fin) { return elevationToDisplayZ(fin) + (zReal - fin); }
const M3D_LIGHT = new THREE.Vector3(0.35, -0.45, 0.82).normalize();
let m3dXray = true, m3dOverlay = null;

/** Tô màu đỉnh theo hướng pháp tuyến (hình học đã ở toạ độ hiển thị) rồi tạo Mesh. */
function m3dBake(geo, color) {
    geo.computeVertexNormals();
    const n = geo.attributes.normal, p = geo.attributes.position, col = new Float32Array(p.count * 3), c0 = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
        const l = Math.max(0, n.getX(i) * M3D_LIGHT.x + n.getY(i) * M3D_LIGHT.y + n.getZ(i) * M3D_LIGHT.z), k = 0.42 + 0.58 * l;
        col[3 * i] = c0.r * k; col[3 * i + 1] = c0.g * k; col[3 * i + 2] = c0.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

function m3dMeshOf(part) {
    const grp = new THREE.Group();
    const add = (geo, color, M) => { if (M) geo.applyMatrix4(M); grp.add(m3dBake(geo, color)); };
    if (part.kind === 'pipe') {
        const A = new THREE.Vector3(part.a[0], part.a[1], m3dDispZ(part.a[2], part.fin[0])), B = new THREE.Vector3(part.b[0], part.b[1], m3dDispZ(part.b[2], part.fin[1]));
        const len = A.distanceTo(B);
        if (len < 1e-6) return null;
        add(new THREE.CylinderGeometry(part.R, part.R, len, 20, 1, false), part.color,
            new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1)));
    } else if (part.kind === 'manhole') {
        const h = part.zTop - part.zBottom, zTopD = elevationToDisplayZ(part.fin), T = part.T || 0, Rz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), part.angle), one = new THREE.Vector3(1, 1, 1);
        if (T > 1e-9) {   // hố ga có thành: thân rỗng (lòng + thành) trên bản đáy dày bằng thành
            const slab = Math.min(T, h * 0.5), shape = new THREE.Shape(), hole = new THREE.Path();
            if (part.round) { shape.absarc(0, 0, part.Wo / 2, 0, Math.PI * 2, false); hole.absarc(0, 0, part.W / 2, 0, Math.PI * 2, true); }
            else {
                const rect = (sh, l, w) => { sh.moveTo(-l / 2, -w / 2); sh.lineTo(l / 2, -w / 2); sh.lineTo(l / 2, w / 2); sh.lineTo(-l / 2, w / 2); sh.closePath(); };
                rect(shape, part.Lo, part.Wo); rect(hole, part.L, part.W);
            }
            shape.holes.push(hole);
            add(new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, h - slab), bevelEnabled: false, curveSegments: 24 }), part.color, new THREE.Matrix4().compose(new THREE.Vector3(part.x, part.y, zTopD - h + slab), Rz, one));
            const sl = part.round ? new THREE.CylinderGeometry(part.Wo / 2, part.Wo / 2, slab, 24).rotateX(Math.PI / 2) : new THREE.BoxGeometry(part.Lo, part.Wo, slab);
            add(sl, part.color, new THREE.Matrix4().compose(new THREE.Vector3(part.x, part.y, zTopD - h + slab / 2), Rz, one));
        } else {
            const geo = part.round ? new THREE.CylinderGeometry(part.W / 2, part.W / 2, h, 24).rotateX(Math.PI / 2) : new THREE.BoxGeometry(part.L, part.W, h);
            add(geo, part.color, new THREE.Matrix4().compose(new THREE.Vector3(part.x, part.y, zTopD - h / 2), Rz, one));
        }
    } else if (part.kind === 'fitting') {
        const M = new THREE.Matrix4().compose(new THREE.Vector3(part.x, part.y, m3dDispZ(part.zc, part.fin)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), part.angle), new THREE.Vector3(1, 1, 1));
        part.model.parts.forEach(q => {
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.pos.slice(), 3)); g.setIndex(new THREE.BufferAttribute(q.index, 1));
            add(g, q.color, M);
        });
    } else return null;
    grp.userData.m3d = { net: part.net.id, kind: part.kind, name: part.name };
    return grp;
}
function pn3dRebuild() {
    if (pn3dGroup) {
        if (pn3dGroup.parent) pn3dGroup.parent.remove(pn3dGroup);
        pn3dGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        pn3dGroup = null;
    }
    if (!pn3dOn) return;
    pn3dGroup = new THREE.Group(); pn3dGroup.name = 'pipe-networks-3d';
    pipeNets.forEach(net => { if (net.nodes.length < 2) return; pnCompute(net); m3dNetParts(net).forEach(p => { const m = m3dMeshOf(p); if (m) pn3dGroup.add(m); }); });
    if (!m3dOverlay) m3dOverlay = new THREE.Scene();
    (m3dXray ? m3dOverlay : scene).add(pn3dGroup);
}
function pn3dToggle(on) {
    pn3dOn = on === undefined ? !pn3dOn : !!on;
    pn3dRebuild();
    const b = document.getElementById('tool-pn3d'); if (b) b.classList.toggle('active', pn3dOn);
    setCommandText(pn3dOn ? 'Command: Đã bật mô hình 3D mạng lưới cấp thoát nước (xoay 3D: Shift + chuột giữa). Nút "Nhìn xuyên" bật/tắt xem ống chôn dưới mặt đất.' : 'Command: Đã tắt mô hình 3D mạng lưới.');
}
/** Bật/tắt "nhìn xuyên mặt đất": vẽ mạng lưới lượt thứ hai sau khi xoá độ sâu nên ống chôn dưới Surface vẫn thấy, vẫn che nhau đúng. */
function pn3dXrayToggle(on) {
    m3dXray = on === undefined ? !m3dXray : !!on;
    pn3dRebuild();
    const b = document.getElementById('tool-pn3dx'); if (b) b.classList.toggle('active', m3dXray);
    setCommandText(m3dXray ? 'Command: Nhìn xuyên mặt đất: BẬT (thấy ống chôn dưới Surface).' : 'Command: Nhìn xuyên mặt đất: TẮT (ống chôn bị Surface che).');
}
(function hookOverlayRender() {
    const r = renderer.render.bind(renderer);
    renderer.render = function (s, c) {
        r(s, c);
        if (s === scene && m3dXray && pn3dGroup && pn3dGroup.parent === m3dOverlay) { const ac = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth(); r(m3dOverlay, c); renderer.autoClear = ac; }
    };
})();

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
