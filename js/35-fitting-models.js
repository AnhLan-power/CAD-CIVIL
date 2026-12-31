/* =========================================================================================
 * CHI TIẾT 3D PHỤ KIỆN CẤP NƯỚC — hình học dùng chung cho hiển thị 3D và xuất IFC
 *
 *  Mọi phụ kiện dựng trong HỆ CỤC BỘ: gốc = điểm giữa trục ống tại nút, +X = chiều dòng chảy, +Y = bên trái, +Z = lên.
 *  Kích thước theo ngoài đời thật, tính từ DN:
 *   - mặt bích: đường kính ngoài ≈ 1.1·DN + 110 mm, dày ≈ 14 mm + 0.1·DN, bu lông 4/8/12 con trên vòng tròn tâm bu lông;
 *   - PHỤ KIỆN GANG (cầu) có mặt bích + bu lông, sơn xanh; ống/phụ kiện nhựa (HDPE, PVC) nối bằng măng sông (vòng đệm).
 *  Danh sách: co (cút, đoạn cong bán kính 1.2·D, theo góc gãy thật), tê (nhánh theo hướng ống nhánh), van cổng (thân, nắp, cần nối dài,
 *  ống bảo vệ, nắp hố van ngang mặt đất; hoặc tay quay đỏ nếu đặt nông), đồng hồ nước (thân, cổ, mặt số, kính, kim, ô số),
 *  trụ cứu hoả nổi (tê, ống đứng, bích chân, thân đỏ, họng Ø65 ×2 + họng Ø100, nắp, đầu vặn, bệ bê tông), côn thu, bịt (bích mù),
 *  van xả cặn (tê + van đứng + hố van), van xả khí (tê + van bi + van xả khí + hố van).
 *  Mỗi mô hình trả về { parts:[{color, pos, index, name}], trimA, trimB, trimBranch } — "trim" là phần ống phải cắt bớt hai bên.
 * ========================================================================================= */

const FM_COL = { gang: 0x1f4e79, steel: 0xb0bec5, bolt: 0x8d99a3, red: 0xc62828, wheel: 0xd32f2f, brass: 0xc9a227, dark: 0x263238, glass: 0x80cbc4, lid: 0x455a64,
    concrete: 0x9e9e9e, hdpe: 0x212121, cap: 0xffc107, sleeve: 0x607d8b, white: 0xf5f5f5, green: 0x2e7d32, nut: 0xcfd8dc };
const FM_X = new THREE.Vector3(1, 0, 0), FM_Y = new THREE.Vector3(0, 1, 0), FM_Z = new THREE.Vector3(0, 0, 1);
const fmRf = dn => (1.1 * dn + 110) / 2000;          // bán kính ngoài mặt bích
const fmTf = dn => 0.014 + 0.1 * dn / 1000;          // bề dày mặt bích
const fmNb = dn => dn <= 65 ? 4 : (dn <= 150 ? 8 : 12);

class FmBuilder {
    constructor() { this.list = []; }
    add(geo, color, name) { if (geo) this.list.push({ geo, color, name: name || '' }); return this; }
    /** Hình trụ / nón giữa 2 điểm (r0 tại p0, r1 tại p1). */
    cyl(p0, p1, r0, r1, color, name, seg) {
        const d = p1.clone().sub(p0), L = d.length(); if (L < 1e-6) return this;
        const g = new THREE.CylinderGeometry(r1, r0, L, seg || 24, 1, false);
        g.applyMatrix4(new THREE.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(FM_Y, d.normalize()), new THREE.Vector3(1, 1, 1)));
        return this.add(g, color, name);
    }
    cylX(x0, x1, r0, r1, color, name, seg) { return this.cyl(new THREE.Vector3(x0, 0, 0), new THREE.Vector3(x1, 0, 0), r0, r1, color, name, seg); }
    cylZ(x, y, z0, z1, r, color, name, seg) { return this.cyl(new THREE.Vector3(x, y, z0), new THREE.Vector3(x, y, z1), r, r, color, name, seg); }
    box(cx, cy, cz, sx, sy, sz, color, name, rotZ) { const g = new THREE.BoxGeometry(sx, sy, sz); if (rotZ) g.rotateZ(rotZ); g.translate(cx, cy, cz); return this.add(g, color, name); }
    sphere(cx, cy, cz, r, color, name, sx, sy, sz) { const g = new THREE.SphereGeometry(r, 20, 14); if (sx) g.scale(sx, sy, sz); g.translate(cx, cy, cz); return this.add(g, color, name); }
    /** Mặt bích tại điểm `pt`, mở ra phía `dir`: đĩa dày tf + bu lông xung quanh. */
    flange(pt, dir, dn, color) {
        const Rf = fmRf(dn), tf = fmTf(dn), nb = fmNb(dn), Rbc = Rf * 0.82, br = 0.0075 + 0.00005 * dn, bl = 2 * tf + 0.03;
        dir = dir.clone().normalize();
        this.cyl(pt, pt.clone().addScaledVector(dir, tf), Rf, Rf, color, 'Mặt bích', 36);
        const u = Math.abs(dir.z) < 0.9 ? new THREE.Vector3().crossVectors(dir, FM_Z).normalize() : new THREE.Vector3().crossVectors(dir, FM_X).normalize(), v = new THREE.Vector3().crossVectors(dir, u);
        const mid = pt.clone().addScaledVector(dir, tf / 2);
        for (let k = 0; k < nb; k++) {
            const a = k / nb * Math.PI * 2 + Math.PI / nb, c = mid.clone().addScaledVector(u, Math.cos(a) * Rbc).addScaledVector(v, Math.sin(a) * Rbc);
            this.cyl(c.clone().addScaledVector(dir, -bl / 2), c.clone().addScaledVector(dir, bl / 2), br, br, FM_COL.bolt, 'Bu lông', 6);
        }
        return tf;
    }
    /** Đầu nối: bích (phụ kiện gang) hoặc măng sông (nhựa). Trả về bề dày đầu nối. */
    end(pt, dir, dn, flanged, color, Ro) {
        if (flanged) return this.flange(pt, dir, dn, color);
        const L = 0.04; this.cyl(pt, pt.clone().addScaledVector(dir.clone().normalize(), L), Ro * 1.1, Ro * 1.1, color, 'Măng sông', 24);
        return L;
    }
    /** Gộp theo màu thành các khối hình học đã nối (positions + index). */
    finalize() {
        const byColor = new Map();
        this.list.forEach(it => { const g = it.geo; if (!g.index) return; if (!byColor.has(it.color)) byColor.set(it.color, { color: it.color, name: it.name, pos: [], idx: [], vo: 0 });
            const e = byColor.get(it.color), p = g.attributes.position, ix = g.index;
            for (let i = 0; i < p.count; i++) e.pos.push(p.getX(i), p.getY(i), p.getZ(i));
            for (let i = 0; i < ix.count; i++) e.idx.push(ix.getX(i) + e.vo);
            e.vo += p.count; });
        return Array.from(byColor.values()).map(e => ({ color: e.color, name: e.name, pos: Float32Array.from(e.pos), index: Uint32Array.from(e.idx) }));
    }
}
class FmArcCurve extends THREE.Curve {   // cung tròn trong mặt phẳng XY: bắt đầu (-t,0) theo +X, rẽ trái (sgn=+1) hoặc phải (-1)
    constructor(Rb, a, t, sgn) { super(); this.Rb = Rb; this.a = a; this.t = t; this.sgn = sgn; }
    getPoint(u, target) { const th = u * this.a; return (target || new THREE.Vector3()).set(-this.t + this.Rb * Math.sin(th), this.sgn * this.Rb * (1 - Math.cos(th)), 0); }
}

/**
 * Dựng mô hình phụ kiện.
 * S = { dn, dn2, dnOut, flanged, wall, gz (cao độ mặt đất trong hệ cục bộ), defl (rad, có dấu: + rẽ trái), brAng (rad, hướng nhánh tê),
 *       bodyColor, facing (±1, cho bịt), first, last }
 */
function fmModel(type, S) {
    const B = new FmBuilder(), V = (x, y, z) => new THREE.Vector3(x, y, z);
    const dn = S.dn, D = dn / 1000, Ro = D / 2 + (S.wall || 0), fl = !!S.flanged, body = S.bodyColor || (fl ? FM_COL.gang : FM_COL.hdpe);
    const gz = S.gz === undefined ? 0.8 : S.gz;
    let trimA = 0, trimB = 0, trimBranch = 0;
    const Rbd = Ro * (fl ? 1.14 : 1.06);
    const flangedEndX = (x, dirSign, dn_, ro_) => B.end(V(x, 0, 0), V(dirSign, 0, 0), dn_, fl, body, ro_);
    // ống đứng (nhánh lên) có bích đầu: trả về bề dày bích
    const riserUp = (dn2, z0, z1) => { const r = dn2 / 2000; B.cylZ(0, 0, z0, z1, r * (fl ? 1.14 : 1.06), body, 'Nhánh', 28); return r; };

    // ---- tê / nhánh: thân chính + nhánh theo hướng phi (mặc định +90°) ----
    const teeBody = (dn2, phi, up) => {
        const D2 = dn2 / 1000, Ro2 = D2 / 2, Lm = Math.max(0.34, 3.4 * D), Lb = Math.max(0.22, 2.0 * D2 + 0.04);
        B.cylX(-Lm / 2, Lm / 2, Rbd, Rbd, body, 'Thân tê', 30);
        const eA = flangedEndX(-Lm / 2, -1, dn, Ro), eB = flangedEndX(Lm / 2, 1, dn, Ro);
        const Rb2 = Ro2 * (fl ? 1.14 : 1.06);
        if (up) { B.cylZ(0, 0, 0, Lb, Rb2, body, 'Nhánh tê', 28); const e2 = B.end(V(0, 0, Lb), FM_Z, dn2, fl, body, Ro2); return { Lm, Lb, eA, eB, e2 }; }
        const dir = V(Math.cos(phi), Math.sin(phi), 0);
        B.cyl(V(0, 0, 0), dir.clone().multiplyScalar(Lb), Rb2, Rb2, body, 'Nhánh tê', 28);
        const e2 = B.end(dir.clone().multiplyScalar(Lb), dir, dn2, fl, body, Ro2);
        return { Lm, Lb, eA, eB, e2 };
    };
    // ---- van cổng: thân + nắp + cần; axisX=true (van nằm ngang trên đường ống) ----
    const gateValve = (cx, cz, withStemToGround) => {
        const Lv = Math.max(0.16, 1.6 * D + 0.02), Rb = Ro * 1.18, hb = Ro * 1.6 + 0.04;
        B.cylX(cx - Lv / 2, cx + Lv / 2, Rb, Rb, body, 'Thân van', 30);
        const eA = B.end(V(cx - Lv / 2, 0, cz), V(-1, 0, 0), dn, fl, body, Ro), eB = B.end(V(cx + Lv / 2, 0, cz), V(1, 0, 0), dn, fl, body, Ro);
        B.cylZ(cx, 0, cz, cz + hb, Ro * 1.0, body, 'Nắp van', 28);                       // cổ van / nắp
        B.cylZ(cx, 0, cz + hb * 0.55, cz + hb * 0.55 + 0.02, Ro * 1.38, body, 'Bích nắp van', 28);
        B.cylZ(cx, 0, cz + hb, cz + hb + 0.07, 0.036, FM_COL.steel, 'Cổ cần', 16);
        if (withStemToGround && gz >= hb + 0.3) {                                        // đặt chôn: cần nối dài + ống bảo vệ + nắp hố van ngang mặt đất
            B.cylZ(cx, 0, cz + hb + 0.07, cz + gz - 0.12, 0.0125, FM_COL.steel, 'Cần nối dài', 12);
            B.cylZ(cx, 0, cz + hb + 0.07, cz + gz - 0.04, 0.075, FM_COL.sleeve, 'Ống bảo vệ', 20);
            B.box(cx, 0, cz + gz - 0.14, 0.045, 0.045, 0.045, FM_COL.nut, 'Đầu vuông');
            B.cylZ(cx, 0, cz + gz - 0.08, cz + gz, 0.14, FM_COL.concrete, 'Vành hố van', 28);
            B.cylZ(cx, 0, cz + gz - 0.005, cz + gz + 0.012, 0.105, FM_COL.lid, 'Nắp hố van', 28);
        } else {                                                                          // đặt nông / trong hầm: tay quay
            const zt = cz + hb + 0.07 + 0.1; B.cylZ(cx, 0, cz + hb + 0.07, zt, 0.0125, FM_COL.steel, 'Cần van', 12);
            const wheel = new THREE.TorusGeometry(0.085, 0.009, 8, 28); wheel.translate(cx, 0, zt); B.add(wheel, FM_COL.wheel, 'Tay quay');
            B.box(cx, 0, zt, 0.17, 0.012, 0.012, FM_COL.wheel, 'Tay quay'); B.box(cx, 0, zt, 0.012, 0.17, 0.012, FM_COL.wheel, 'Tay quay');
        }
        return { Lv, eA, eB };
    };

    switch (type) {
        case 'elbow': {
            const a = Math.abs(S.defl || 0);
            if (a < 5 * Math.PI / 180) return fmModel('coupling', S);
            const aa = Math.min(a, 100 * Math.PI / 180), sgn = (S.defl || 0) >= 0 ? 1 : -1, Rb = Math.max(1.2 * D, 0.12), t = Rb * Math.tan(aa / 2);
            B.add(new THREE.TubeGeometry(new FmArcCurve(Rb, aa, t, sgn), Math.max(8, Math.ceil(aa / (Math.PI / 18))), Rbd, 24, false), body, 'Thân co');
            const dirEnd = V(Math.cos(aa), sgn * Math.sin(aa), 0), pEnd = dirEnd.clone().multiplyScalar(t);
            const e1 = B.end(V(-t, 0, 0), V(-1, 0, 0), dn, fl, body, Ro), e2 = B.end(pEnd, dirEnd, dn, fl, body, Ro);
            trimA = t + e1; trimB = t + e2; break;
        }
        case 'coupling': {   // gãy rất nhẹ: măng sông
            B.cylX(-0.07, 0.07, Ro * 1.12, Ro * 1.12, fl ? FM_COL.gang : FM_COL.hdpe, 'Măng sông', 24); trimA = trimB = 0.07; break;
        }
        case 'tee': {
            const dn2 = S.dn2 || dn, r = teeBody(dn2, S.brAng === undefined ? Math.PI / 2 : S.brAng, false);
            trimA = r.Lm / 2 + r.eA; trimB = r.Lm / 2 + r.eB; trimBranch = r.Lb + r.e2; break;
        }
        case 'valve': {
            const v = gateValve(0, 0, true); trimA = v.Lv / 2 + v.eA; trimB = v.Lv / 2 + v.eB; break;
        }
        case 'reducer': {
            const dnB = S.dnOut && S.dnOut !== dn ? S.dnOut : (S.dn2 || Math.max(25, Math.round(dn * 0.6 / 5) * 5)), D2 = dnB / 1000, Ro2 = D2 / 2;
            const Lr = Math.max(0.22, 2.0 * Math.abs(D - D2) + 0.18), r1 = Rbd, r2 = Ro2 * (fl ? 1.14 : 1.06);
            B.cylX(-Lr / 2, Lr / 2, r1, r2, body, 'Thân côn', 30);
            const e1 = B.end(V(-Lr / 2, 0, 0), V(-1, 0, 0), dn, fl, body, Ro), e2 = B.end(V(Lr / 2, 0, 0), V(1, 0, 0), dnB, fl, body, Ro2);
            trimA = Lr / 2 + e1; trimB = Lr / 2 + e2; break;
        }
        case 'cap': {
            const f = S.facing === -1 ? -1 : 1, L = 0.08;
            B.cylX(0, f * L, Rbd, Rbd, body, 'Thân bịt', 28);
            if (fl) B.flange(V(f * L, 0, 0), V(f, 0, 0), dn, body); else { B.cylX(f * L, f * (L + 0.02), Ro * 1.1, Ro * 1.1, body, 'Nắp bịt', 24); }
            if (f === 1) trimB = 0; else trimA = 0; break;
        }
        case 'meter': {
            const Lm = Math.max(0.26, 2.2 * D + 0.06), Rb = Ro * 1.38, bodyCol = dn >= 80 ? FM_COL.gang : FM_COL.brass;
            B.cylX(-Lm * 0.28, Lm * 0.28, Rb, Rb, bodyCol, 'Thân đồng hồ', 32);
            B.cylX(-Lm / 2, -Lm * 0.28, Ro * 1.12, Rb, bodyCol, 'Cổ đồng hồ', 28); B.cylX(Lm * 0.28, Lm / 2, Rb, Ro * 1.12, bodyCol, 'Cổ đồng hồ', 28);
            const e1 = B.end(V(-Lm / 2, 0, 0), V(-1, 0, 0), dn, true, FM_COL.gang, Ro), e2 = B.end(V(Lm / 2, 0, 0), V(1, 0, 0), dn, true, FM_COL.gang, Ro);
            const rr = Math.max(0.055, Ro * 0.95), zTop = Rb * 0.92;                     // cụm hiển thị số
            B.cylZ(0, 0, zTop - 0.02, zTop + 0.05, rr * 0.8, bodyCol, 'Cổ mặt số', 24);
            B.cylZ(0, 0, zTop + 0.05, zTop + 0.095, rr * 1.25, FM_COL.dark, 'Vỏ mặt số', 32);
            B.cylZ(0, 0, zTop + 0.095, zTop + 0.101, rr * 1.12, FM_COL.glass, 'Kính', 32);
            B.box(0, rr * 0.45, zTop + 0.103, rr * 0.8, rr * 0.28, 0.004, FM_COL.white, 'Ô số');
            B.box(rr * 0.22, -rr * 0.1, zTop + 0.104, rr * 0.7, 0.006, 0.003, FM_COL.wheel, 'Kim', 0.5);
            trimA = Lm / 2 + e1; trimB = Lm / 2 + e2; break;
        }
        case 'hydrant': {
            const Dh = 0.1, Rh = Dh / 2, r = teeBody(Math.round(Dh * 1000), 0, true), zRise0 = r.Lb + fmTf(100);
            const zb = Math.max(zRise0 + 0.06, gz - 0.28);
            B.cylZ(0, 0, zRise0, zb, Rh * 1.08, FM_COL.gang, 'Ống đứng', 24);
            B.flange(V(0, 0, zb), FM_Z, 100, FM_COL.red);
            const zb1 = zb + fmTf(100);
            B.cylZ(0, 0, zb1, gz + 0.12, 0.078, FM_COL.red, 'Thân trụ', 28);
            B.cylZ(0, 0, gz - 0.09, gz, 0.23, FM_COL.concrete, 'Bệ bê tông', 32);
            B.cylZ(0, 0, gz + 0.12, gz + 0.62, 0.088, FM_COL.red, 'Thân trụ trên', 30);
            B.cylZ(0, 0, gz + 0.10, gz + 0.13, 0.1, FM_COL.red, 'Gờ thân', 30);
            const dome = new THREE.SphereGeometry(0.088, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(Math.PI / 2); dome.translate(0, 0, gz + 0.62); B.add(dome, FM_COL.red, 'Nắp trụ');
            B.cylZ(0, 0, gz + 0.70, gz + 0.745, 0.022, FM_COL.nut, 'Đầu vặn', 5);
            [[0, 1], [0, -1]].forEach(([, s]) => { B.cyl(V(0, s * 0.07, gz + 0.5), V(0, s * 0.165, gz + 0.5), 0.034, 0.034, FM_COL.red, 'Họng Ø65', 20); B.cyl(V(0, s * 0.165, gz + 0.5), V(0, s * 0.195, gz + 0.5), 0.04, 0.04, FM_COL.cap, 'Nắp họng', 20); });
            B.cyl(V(0.07, 0, gz + 0.32), V(0.19, 0, gz + 0.32), 0.055, 0.055, FM_COL.red, 'Họng Ø100', 24); B.cyl(V(0.19, 0, gz + 0.32), V(0.225, 0, gz + 0.32), 0.063, 0.063, FM_COL.cap, 'Nắp họng', 24);
            trimA = r.Lm / 2 + r.eA; trimB = r.Lm / 2 + r.eB; break;
        }
        case 'wash': {   // van xả cặn: tê + van đứng + hố van
            const dn2 = S.dn2 || Math.max(50, Math.min(dn, 80)), r = teeBody(dn2, 0, true), D2 = dn2 / 1000, Ro2 = D2 / 2, tf2 = fmTf(dn2);
            const zv = r.Lb + tf2 + 0.02, Lv = Math.max(0.15, 1.6 * D2 + 0.02), Rv = Ro2 * 1.18;
            B.cylZ(0, 0, r.Lb + tf2, zv, Ro2 * 1.1, body, 'Ống nối', 24);
            B.cylZ(0, 0, zv, zv + Lv, Rv, body, 'Thân van', 28);
            B.flange(V(0, 0, zv), FM_Z, dn2, body); B.flange(V(0, 0, zv + Lv - tf2), FM_Z, dn2, body);
            B.cyl(V(0, 0, zv + Lv / 2), V(0, 0.13, zv + Lv / 2), 0.04, 0.04, body, 'Nắp van', 20); B.cyl(V(0, 0.13, zv + Lv / 2), V(0, 0.2, zv + Lv / 2), 0.012, 0.012, FM_COL.steel, 'Cần van', 10);
            const wheel = new THREE.TorusGeometry(0.075, 0.008, 8, 24); wheel.rotateX(Math.PI / 2); wheel.translate(0, 0.2, zv + Lv / 2); B.add(wheel, FM_COL.wheel, 'Tay quay');
            B.cylZ(0, 0, zv + Lv, Math.max(zv + Lv + 0.05, gz - 0.02), 0.13, FM_COL.sleeve, 'Hố van', 28);
            B.cylZ(0, 0, gz - 0.005, gz + 0.012, 0.15, FM_COL.lid, 'Nắp hố van', 28);
            trimA = r.Lm / 2 + r.eA; trimB = r.Lm / 2 + r.eB; break;
        }
        case 'air': {    // van xả khí: tê + van bi + van xả khí + hố van
            const dn2 = S.dn2 || 50, r = teeBody(dn2, 0, true), D2 = dn2 / 1000, Ro2 = D2 / 2, tf2 = fmTf(dn2), z0 = r.Lb + tf2;
            B.sphere(0, 0, z0 + 0.06, 0.05, body, 'Van bi'); B.cylZ(0, 0, z0, z0 + 0.12, Ro2 * 1.1, body, 'Ống nối', 24);
            B.box(0.05, 0, z0 + 0.06, 0.12, 0.016, 0.012, FM_COL.wheel, 'Tay gạt van bi');
            B.cylZ(0, 0, z0 + 0.12, z0 + 0.14, 0.07, body, 'Bích van', 24);
            B.cylZ(0, 0, z0 + 0.14, z0 + 0.34, 0.07, FM_COL.green, 'Thân van xả khí', 26);
            const dome = new THREE.SphereGeometry(0.07, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(Math.PI / 2); dome.translate(0, 0, z0 + 0.34); B.add(dome, FM_COL.green, 'Nắp van xả khí');
            B.cylZ(0, 0, z0 + 0.4, z0 + 0.42, 0.012, FM_COL.steel, 'Lỗ thoát khí', 8);
            B.cylZ(0, 0, r.Lb, Math.max(z0 + 0.5, gz - 0.02), 0.15, FM_COL.sleeve, 'Hố van', 28);
            B.cylZ(0, 0, gz - 0.005, gz + 0.012, 0.17, FM_COL.lid, 'Nắp hố van', 28);
            trimA = r.Lm / 2 + r.eA; trimB = r.Lm / 2 + r.eB; break;
        }
        default: { B.cylX(-0.07, 0.07, Ro * 1.12, Ro * 1.12, body, 'Phụ kiện', 24); trimA = trimB = 0.07; }
    }
    return { type, parts: B.finalize(), trimA, trimB, trimBranch };
}

/** Phụ kiện nào cần mặt bích (gang/thép) và màu thân theo vật liệu. */
function fmMaterialStyle(material) {
    const m = String(material || '').toLowerCase();
    const plastic = /hdpe|pvc|pe|nhựa|ppr/.test(m), brass = /đồng|brass|cu/.test(m);
    return { flanged: !plastic && !brass, bodyColor: plastic ? FM_COL.hdpe : (brass ? FM_COL.brass : (/thép|steel/.test(m) ? 0x455a64 : FM_COL.gang)) };
}
const fmWrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
/** Độ dài đoạn ống bị cắt ở đầu nhánh tê (cho ống nhánh đấu nối vào tê). */
function fmBranchTrim(dn2, material) { const st = fmMaterialStyle(material); const Lb = Math.max(0.22, 2.0 * dn2 / 1000 + 0.04); return Lb + (st.flanged ? fmTf(dn2) : 0.04); }
