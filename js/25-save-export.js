/* =========================================================================================
 * LƯU / XUẤT BẢN VẼ: DXF (AutoCAD 2013+, UTF-8) và DWG (ghi bằng WebAssembly từ chính DXF này)
 *
 *  Cấu trúc file dựa trên KHUNG DXF R2013 chuẩn (js/27-dxf-template.js, sinh từ ezdxf — loại file AutoCAD mở bình thường:
 *  đủ HEADER/CLASSES/TABLES (VPORT, LTYPE, LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD)/BLOCKS/OBJECTS với layout).
 *
 *  Nội dung được lưu:
 *   - Bản vẽ nhập (DXF/DWG): GIỮ NGUYÊN đối tượng gốc — LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, ELLIPSE, SPLINE, TEXT, MTEXT,
 *     POINT, 3DFACE, SOLID, INSERT + định nghĩa BLOCK (kể cả block lồng, xref) và DIMENSION (kèm block ẩn danh *Dn).
 *     Đối tượng nào đã bị chuyển thành đối tượng tự vẽ để sửa thì khối gốc chứa nó được "rã" thành hình thường, phần còn lại giữ nguyên.
 *     Chữ font VNI được đổi sang Unicode (style Standard = Arial) để AutoCAD hiển thị đúng.
 *   - Đối tượng tự vẽ: LINE, đa tuyến, đường tròn, chữ (TEXT/MTEXT có màu, góc quay), điểm cao độ (POINT + chữ), Alignment, trắc dọc đã đặt.
 *   - Mạng lưới cấp thoát nước (mặt bằng) trên layer THOAT_NUOC, CAP_NUOC (và _CHU cho chữ).
 *   - Tuỳ chọn: Surface (3DFACE), Corridor / nút giao (3DFACE có màu theo vật liệu).
 *   - Bảng Layer: màu (ACI + RGB), kiểu nét (kèm định nghĩa), độ dày nét, khoá/đóng băng/tắt, in.
 *  Toạ độ được cộng lại gốc đã trừ khi nhập (toạ độ bản vẽ gốc, VD VN2000).
 * ========================================================================================= */

const EXP_ACI_BASE = [[1, 0xff0000], [2, 0xffff00], [3, 0x00ff00], [4, 0x00ffff], [5, 0x0000ff], [6, 0xff00ff], [7, 0xffffff], [8, 0x808080], [9, 0xc0c0c0],
    [250, 0x333333], [251, 0x505050], [252, 0x696969], [253, 0x828282], [254, 0xbebebe]];
function expAci(rgb) { // ACI gần nhất (cho phần mềm không đọc true color)
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    let best = 7, bd = Infinity;
    EXP_ACI_BASE.forEach(([i, c]) => { const d = (((c >> 16) & 255) - r) ** 2 + (((c >> 8) & 255) - g) ** 2 + ((c & 255) - b) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
}
const expNum = v => (v === undefined || v === null || isNaN(v) || Math.abs(v) < 1e-12) ? '0' : String(+(+v).toFixed(6));
const expLayerName = n => String(n || '0').replace(/\|/g, '$0$').replace(/[<>\/\\":;?*,=`]/g, '_').slice(0, 255) || '0';
const expBlockName = n => String(n || '').replace(/[<>\/\\":;?,=`|]/g, '_').slice(0, 255);
const RAD2DEG = 180 / Math.PI;

function expOffset() { return (typeof importedModel !== 'undefined' && importedModel && importedModel.off) ? importedModel.off : { x: 0, y: 0 }; }

// ------------------------------------------------------------------------------------------
// 1) Gom nội dung: (a) bản ghi phẳng (đối tượng tự vẽ, mạng lưới, hình rã) và (b) đối tượng gốc của file nhập
// ------------------------------------------------------------------------------------------
function expCollect(opts) {
    opts = Object.assign({ entities: true, imported: true, networks: true, grading: true, surface: false, corridor: false }, opts || {});
    const off = expOffset(), L = [], skipped = {};
    const ab = (x, y) => [x + off.x, y + off.y];
    const addTxt = (layer, color, x, y, z, h, rot, text, ha, va) => L.push({ t: text.indexOf('\n') !== -1 ? 'MTEXT' : 'TEXT', layer, color, x, y, z, h, rot, text, ha, va });
    const json = [];   // chỉ số các đối tượng gốc (dxf.entities) được ghi nguyên vẹn
    if (opts.corridor && typeof m3dPrepareReal === 'function') m3dPrepareReal(); // dựng khối Corridor với cao độ thật (không phóng đại)

    if (opts.entities) {
        entities.forEach(e => {
            const o = e.object, layer = e.layerName || '0';
            if (o.updateMatrixWorld) o.updateMatrixWorld(true);
            const base = o.userData && o.userData.baseColor !== undefined ? o.userData.baseColor : null;
            if (e.type === 'LINE' || e.type === 'POLYLINE' || e.type === 'RECTANGLE' || e.type === 'CIRCLE') {
                const pa = o.geometry.attributes.position, v = new THREE.Vector3(), pts = [];
                for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); pts.push(ab(v.x, v.y).concat([v.z])); }
                if (e.type === 'CIRCLE' && pts.length >= 12) {
                    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
                    const r = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / pts.length;
                    L.push({ t: 'CIRCLE', layer, color: base, cx, cy, cz: pts[0][2], r });
                } else if (e.type === 'LINE' && pts.length === 2) L.push({ t: 'LINE', layer, color: base, p: pts });
                else L.push({ t: 'LWPOLY', layer, color: base, pts, closed: !!o.isLineLoop });
            } else if (e.type === 'TEXT' && o.isSprite) {
                const p = new THREE.Vector3(); o.getWorldPosition(p);
                const a = ab(p.x, p.y), css = o.userData.textColor, col = css ? parseInt(css.slice(1), 16) : base;
                addTxt(layer, col, a[0], a[1], 0, getTextSpriteHeight(o), (o.material.rotation || 0) * RAD2DEG, o.userData.text || '', 1, 2);
            } else if (e.type === 'POINT' && o.userData.pointXY) {
                const a = ab(o.userData.pointXY.x, o.userData.pointXY.y), z = o.userData.elevation || 0;
                L.push({ t: 'POINT', layer, color: base, x: a[0], y: a[1], z });
                addTxt(layer, base, a[0] + 0.4, a[1] + 0.4, 0, 1.0, 0, (+z).toFixed(2), 0, 0);
            } else if (e.type === 'ALIGNMENT' && o.userData.boundaryPts && typeof buildAlignmentPath === 'function') {
                const info = o.userData.alignmentInfo || {};
                const { path } = buildAlignmentPath(o.userData.boundaryPts, info.radius || 0);
                L.push({ t: 'LWPOLY', layer: layer === '0' ? 'ALIGNMENT' : layer, color: null, pts: path.map(p => ab(p.x, p.y).concat([0])), closed: false });
            } else if (e.type === 'CORRIDOR' || e.type === 'INTERSECTION') {
                if (opts.corridor && typeof expMeshFaces === 'function') expMeshFaces(e, L, ab);
            } else if (['SURFACE', 'PROFILEVIEW', 'SECTIONVIEW'].indexOf(e.type) === -1) {
                skipped[e.type] = (skipped[e.type] || 0) + 1;
            }
        });
    }

    if (opts.imported && typeof importedModel !== 'undefined' && importedModel && importSession && importSession.dxf) {
        const dxf = importSession.dxf, ents = dxf.entities || [];
        // khối gốc chứa đối tượng đã bị chuyển thành đối tượng tự vẽ -> "rã" (ghi phần còn lại thành hình thường)
        const exploded = new Set();
        importedModel.items.forEach(it => { if (it.promoted && it.src >= 0) exploded.add(it.src); });
        textElements.forEach(t => { if (t.promoted && t.src >= 0) exploded.add(t.src); });
        for (let i = 0; i < ents.length; i++) {
            const e = ents[i];
            if (e.inPaperSpace) continue;
            if (exploded.has(i)) continue; // phần còn lại được ghi bên dưới
            json.push(i);
        }
        importedModel.items.forEach(it => {
            if (it.promoted) return;
            if (!(it.src === -2 || exploded.has(it.src))) return; // đã ghi nguyên vẹn (hoặc là nội dung xref: giữ liên kết, không nhúng)
            const layer = it.layer, color = it.color != null ? it.color : null, n = it.xy.length / 2;
            if (it.kind === 'LINE' && n === 2) L.push({ t: 'LINE', layer, color, p: [[it.xy[0], it.xy[1], 0], [it.xy[2], it.xy[3], 0]] });
            else if (it.kind === 'CIRCLE' && n >= 12) {
                let cx = 0, cy = 0; for (let i = 0; i < n; i++) { cx += it.xy[2 * i]; cy += it.xy[2 * i + 1]; } cx /= n; cy /= n;
                let r = 0; for (let i = 0; i < n; i++) r += Math.hypot(it.xy[2 * i] - cx, it.xy[2 * i + 1] - cy); r /= n;
                L.push({ t: 'CIRCLE', layer, color, cx, cy, cz: 0, r });
            } else {
                const pts = []; for (let i = 0; i < n; i++) pts.push([it.xy[2 * i], it.xy[2 * i + 1], 0]);
                L.push({ t: 'LWPOLY', layer, color, pts, closed: !!it.closed });
            }
        });
        textElements.forEach(t => {
            if (t.promoted || !exploded.has(t.src)) return;
            const a = ab(t.position.x, t.position.y);
            const ha = t.fx === 0 ? 0 : (t.fx === -1 ? 2 : 1), va = t.fy === 0 ? 3 : (t.fy === -1 ? 1 : (t.fy === -0.5 ? 2 : 0));
            addTxt(t.layer, t.color != null ? t.color : null, a[0], a[1], 0, t.height || 2.5, t.rotation || 0, t.text, ha, va);
        });
    }

    let keepSel = null, netRebuilt = false;
    const visitPn = o => {
            const u = o.userData || {};
            const lay = u.pnLayer || 'MANG_LUOI';
            if (o.isSprite && u.pnText) {
                const p = new THREE.Vector3(); o.getWorldPosition(p);
                const a = ab(p.x, p.y), cx = u.pnCx === undefined ? 0.5 : u.pnCx, cy = u.pnCy === undefined ? 0.5 : u.pnCy;
                addTxt(lay + '_CHU', u.pnColor, a[0], a[1], 0, u.pnH, (u.pnRot || 0) * RAD2DEG, u.pnText, cx < 0.25 ? 0 : (cx > 0.75 ? 2 : 1), cy < 0.25 ? 1 : (cy > 0.75 ? 3 : 2));
            } else if (o.isMesh && u.pnQuad) {
                const pa = o.geometry.attributes.position, q = [];
                for (let i = 0; i < 4; i++) { const a = ab(pa.getX(i), pa.getY(i)); q.push([a[0], a[1], 0]); }
                L.push({ t: 'SOLID', layer: lay, color: u.pnColor, p: [q[0], q[1], q[3], q[2]] });
            } else if ((o.isLine || o.isLineLoop) && u.pnColor !== undefined) {
                const pa = o.geometry.attributes.position, pts = [];
                for (let i = 0; i < pa.count; i++) { const a = ab(pa.getX(i), pa.getY(i)); pts.push([a[0], a[1], 0]); }
                L.push({ t: 'LWPOLY', layer: lay, color: u.pnColor, pts, closed: !!o.isLineLoop });
            }
    };
    if (opts.networks && typeof pnGroup !== 'undefined' && pnGroup) {
        keepSel = pnSel; pnSel = null; netRebuilt = true; pnRebuildGraphics(); // xuất không kèm màu vàng của đối tượng đang chọn
        pnGroup.updateMatrixWorld(true); pnGroup.traverse(visitPn);
    }
    if (opts.grading !== false && typeof grGroup !== 'undefined' && grGroup && gradingZones.length) { grGroup.updateMatrixWorld(true); grGroup.traverse(visitPn); }
    if (netRebuilt) { pnSel = keepSel; pnRebuildGraphics(); }
    if (opts.surface && typeof currentSurface !== 'undefined' && currentSurface && currentSurface.userData.triangulation) {
        const { points, triangles } = currentSurface.userData.triangulation;
        triangles.forEach(tri => {
            const P = tri.map(i => { const p = points[i], a = ab(p.x, p.y); return [a[0], a[1], p.z]; });
            L.push({ t: '3DFACE', layer: 'SURFACE', color: null, p: [P[0], P[1], P[2], P[2]] });
        });
    }
    if (typeof m3dReleaseReal === 'function') m3dReleaseReal();
    return { list: L, json, skipped, off };
}

// ------------------------------------------------------------------------------------------
// 2) Bộ ghi DXF theo khung chuẩn
// ------------------------------------------------------------------------------------------
class DxfLines {
    constructor() { this.a = []; }
    g(c, v) { this.a.push(String(c).padStart(3, ' '), String(v)); }
    text() { return this.a.join('\n'); }
}

/** Ghi 1 đối tượng gốc (JSON do dxf-parser) thành bản ghi DXF. Trả về false nếu không hỗ trợ. */
function expWriteJson(L, ctx, e, owner) {
    const P3 = (c, p) => { p = p || { x: 0, y: 0, z: 0 }; L.g(c, expNum(p.x)); L.g(c + 10, expNum(p.y)); L.g(c + 20, expNum(p.z)); };
    const layer = expLayerName(e.layer || '0');
    const known = ctx.known;
    const start = (type, sub) => {
        L.g(0, type); L.g(5, ctx.nh()); L.g(330, owner); L.g(100, 'AcDbEntity'); L.g(8, layer);
        const lt = e.lineType && !/^by(layer|block)$/i.test(e.lineType) && known.lt.has(String(e.lineType).toUpperCase()) ? e.lineType : null;
        if (lt) { L.g(6, lt); ctx.ltNeeded.add(lt); }
        if (e.colorIndex !== undefined && e.colorIndex !== null) L.g(62, e.colorIndex);
        else if (e.color !== undefined && e.color !== null) { L.g(62, expAci(e.color)); L.g(420, e.color & 0xffffff); }
        if (sub) L.g(100, sub);
    };
    const vniOf = ctx.vniOf;
    switch (e.type) {
        case 'LINE':
            if (!e.vertices || e.vertices.length < 2) return false;
            start('LINE', 'AcDbLine'); P3(10, e.vertices[0]); P3(11, e.vertices[1]); return true;
        case 'LWPOLYLINE': case 'POLYLINE': {
            const v = (e.vertices || []).filter(q => q && isFinite(q.x));
            if (v.length < 2 || e.isPolyfaceMesh || e.is3dPolygonMesh) return false;
            const is3d = e.is3dPolyline || v.some(q => Math.abs(q.z || 0) > 1e-9);
            if (e.type === 'POLYLINE' && is3d) {
                L.g(0, 'POLYLINE'); L.g(5, ctx.nh()); L.g(330, owner); L.g(100, 'AcDbEntity'); L.g(8, layer); L.g(100, 'AcDb3dPolyline');
                L.g(66, 1); L.g(10, 0); L.g(20, 0); L.g(30, 0); L.g(70, 8 | (e.shape ? 1 : 0));
                v.forEach(q => { L.g(0, 'VERTEX'); L.g(5, ctx.nh()); L.g(330, owner); L.g(100, 'AcDbEntity'); L.g(8, layer); L.g(100, 'AcDbVertex'); L.g(100, 'AcDb3dPolylineVertex'); P3(10, q); L.g(70, 32); });
                L.g(0, 'SEQEND'); L.g(5, ctx.nh()); L.g(330, owner); L.g(100, 'AcDbEntity'); L.g(8, layer);
                return true;
            }
            start('LWPOLYLINE', 'AcDbPolyline'); L.g(90, v.length); L.g(70, e.shape ? 1 : 0);
            if (e.elevation) L.g(38, expNum(e.elevation));
            v.forEach(q => { L.g(10, expNum(q.x)); L.g(20, expNum(q.y)); if (q.startWidth) L.g(40, expNum(q.startWidth)); if (q.endWidth) L.g(41, expNum(q.endWidth)); if (q.bulge) L.g(42, expNum(q.bulge)); });
            return true;
        }
        case 'ARC':
            if (!e.center || !(e.radius > 0)) return false;
            start('ARC', 'AcDbCircle'); P3(10, e.center); L.g(40, expNum(e.radius)); L.g(100, 'AcDbArc'); L.g(50, expNum((e.startAngle || 0) * RAD2DEG)); L.g(51, expNum((e.endAngle === undefined ? Math.PI * 2 : e.endAngle) * RAD2DEG)); return true;
        case 'CIRCLE':
            if (!e.center || !(e.radius > 0)) return false;
            start('CIRCLE', 'AcDbCircle'); P3(10, e.center); L.g(40, expNum(e.radius)); return true;
        case 'ELLIPSE':
            if (!e.center || !e.majorAxisEndPoint) return false;
            start('ELLIPSE', 'AcDbEllipse'); P3(10, e.center); P3(11, e.majorAxisEndPoint); L.g(210, 0); L.g(220, 0); L.g(230, 1);
            L.g(40, expNum(e.axisRatio || 1)); L.g(41, expNum(e.startAngle || 0)); L.g(42, expNum(e.endAngle === undefined ? Math.PI * 2 : e.endAngle)); return true;
        case 'SPLINE': {
            const cp = (e.controlPoints || []).filter(q => q && isFinite(q.x)), fp = (e.fitPoints || []).filter(q => q && isFinite(q.x));
            if (cp.length < 2 && fp.length < 2) return false;
            const kn = e.knotValues || [], deg = e.degreeOfSplineCurve || 3;
            start('SPLINE', 'AcDbSpline'); L.g(210, 0); L.g(220, 0); L.g(230, 1);
            L.g(70, 8 | (e.closed ? 1 : 0) | (e.periodic ? 2 : 0)); L.g(71, deg); L.g(72, kn.length); L.g(73, cp.length); L.g(74, fp.length);
            kn.forEach(k => L.g(40, expNum(k)));
            cp.forEach(q => P3(10, q)); fp.forEach(q => P3(11, q)); return true;
        }
        case 'TEXT': {
            const sp = e.startPoint || e.position || e.insertionPoint;
            if (!sp || e.text === undefined) return false;
            let txt = String(e.text);
            if (vniOf(e)) txt = vniToUnicode(txt);
            start('TEXT', 'AcDbText'); P3(10, sp); L.g(40, expNum(e.textHeight || 2.5)); L.g(1, txt); L.g(50, expNum(e.rotation || 0));
            if (e.xScale && Math.abs(e.xScale - 1) > 1e-9) L.g(41, expNum(e.xScale));
            L.g(7, 'Standard'); L.g(72, e.halign || 0);
            if ((e.halign || e.valign) && e.endPoint) P3(11, e.endPoint);
            L.g(100, 'AcDbText'); L.g(73, e.valign || 0); return true;
        }
        case 'MTEXT': {
            if (!e.position || e.text === undefined) return false;
            let txt = String(e.text);
            if (vniOf(e) || /\\f[^;|]*vni/i.test(txt)) txt = impParseMText(txt, vniOf(e)).replace(/\n/g, '\\P'); // chữ VNI: bỏ định dạng, đổi sang Unicode
            start('MTEXT', 'AcDbMText'); P3(10, e.position); L.g(40, expNum(e.height || 2.5)); L.g(41, expNum(e.width || 0)); L.g(71, e.attachmentPoint || 1); L.g(72, 1);
            L.g(1, txt); L.g(7, 'Standard'); if (e.rotation) L.g(50, expNum(e.rotation)); return true;
        }
        case 'POINT':
            if (!e.position) return false;
            start('POINT', 'AcDbPoint'); P3(10, e.position); return true;
        case '3DFACE': {
            const v = (e.vertices || []).filter(q => q && isFinite(q.x));
            if (v.length < 3) return false;
            start('3DFACE', 'AcDbFace'); for (let i = 0; i < 4; i++) P3(10 + i, v[Math.min(i, v.length - 1)]); return true;
        }
        case 'SOLID': {
            const v = (e.points || []).filter(q => q && isFinite(q.x));
            if (v.length < 3) return false;
            start('SOLID', 'AcDbTrace'); for (let i = 0; i < 4; i++) P3(10 + i, v[Math.min(i, v.length - 1)]); return true;
        }
        case 'INSERT': {
            if (!e.name) return false;
            const bn = expBlockName(e.name);
            ctx.needBlock(e.name);
            start('INSERT', 'AcDbBlockReference'); L.g(2, bn); P3(10, e.position);
            if (e.xScale !== undefined && e.xScale !== 1) L.g(41, expNum(e.xScale));
            if (e.yScale !== undefined && e.yScale !== 1) L.g(42, expNum(e.yScale));
            if (e.zScale !== undefined && e.zScale !== 1) L.g(43, expNum(e.zScale));
            if (e.rotation) L.g(50, expNum(e.rotation));
            if (e.columnCount > 1) { L.g(70, e.columnCount); L.g(44, expNum(e.columnSpacing)); }
            if (e.rowCount > 1) { L.g(71, e.rowCount); L.g(45, expNum(e.rowSpacing)); }
            return true;
        }
        case 'DIMENSION': {
            if (!e.block) return false;
            const type = (e.dimensionType || 0), base = type & 7;
            ctx.needBlock(e.block);
            start('DIMENSION', 'AcDbDimension'); L.g(2, expBlockName(e.block)); P3(10, e.anchorPoint); P3(11, e.middleOfText);
            if (e.insertionPoint) P3(12, e.insertionPoint);
            L.g(70, type); L.g(71, e.attachmentPoint || 5); L.g(1, e.text === undefined ? '' : e.text); L.g(3, 'Standard');
            if (e.actualMeasurement) L.g(42, expNum(e.actualMeasurement));
            if (base === 0 || base === 1) {
                L.g(100, 'AcDbAlignedDimension'); P3(13, e.linearOrAngularPoint1); P3(14, e.linearOrAngularPoint2); L.g(50, expNum(e.angle || 0));
                if (base === 0) L.g(100, 'AcDbRotatedDimension');
            } else if (base === 2) { L.g(100, 'AcDb2LineAngularDimension'); P3(13, e.linearOrAngularPoint1); P3(14, e.linearOrAngularPoint2); P3(15, e.diameterOrRadiusPoint); P3(16, e.arcPoint); }
            else if (base === 5) { L.g(100, 'AcDb3PointAngularDimension'); P3(13, e.linearOrAngularPoint1); P3(14, e.linearOrAngularPoint2); P3(15, e.diameterOrRadiusPoint); P3(16, e.arcPoint); }
            else if (base === 3) { L.g(100, 'AcDbDiametricDimension'); P3(15, e.diameterOrRadiusPoint); L.g(40, 0); }
            else if (base === 4) { L.g(100, 'AcDbRadialDimension'); P3(15, e.diameterOrRadiusPoint); L.g(40, 0); }
            else if (base === 6) { L.g(100, 'AcDbOrdinateDimension'); P3(13, e.linearOrAngularPoint1); P3(14, e.linearOrAngularPoint2); }
            return true;
        }
        default: return false;
    }
}

function expBuildDxf(opts) {
    const { list, json, skipped, off } = expCollect(opts);
    const T = DXF_TPL, H = T.H;
    let hnd = parseInt(H.SEED, 16);
    const nh = () => (hnd++).toString(16).toUpperCase();
    const dxf = (typeof importSession !== 'undefined' && importSession && importSession.dxf) ? importSession.dxf : null;
    const blocks = dxf ? (dxf.blocks || {}) : {};
    const known = { lt: new Set(['CONTINUOUS']) };
    if (typeof impLinetypes !== 'undefined') impLinetypes.forEach((d, k) => { if (d.pattern && d.pattern.length >= 2) known.lt.add(k); });
    // font VNI? (theo style của chữ)
    const si = dxf && importSession.rawText ? impScanTextStyles(importSession.rawText) : { handleStyle: new Map(), styleFont: new Map(), hasVni: false };
    const vniOf = e => {
        if (!si.hasVni || !e.handle) return false;
        const st = si.handleStyle.get(String(e.handle).toUpperCase()), font = st ? si.styleFont.get(st.toUpperCase()) : null;
        return isVniName(font) || isVniName(st);
    };
    const ctx = { nh, known, vniOf, ltNeeded: new Set(), needed: new Map(), queue: [], needBlock(name) { if (!this.needed.has(name) && blocks[name]) { this.needed.set(name, null); this.queue.push(name); } } };

    // ---- đối tượng (ENTITIES) ----
    const EN = new DxfLines();
    const MS = H.MS;
    const common = (type, e, sub) => {
        EN.g(0, type); EN.g(5, nh()); EN.g(330, MS); EN.g(100, 'AcDbEntity'); EN.g(8, expLayerName(e.layer));
        if (e.color !== null && e.color !== undefined) { EN.g(62, expAci(e.color)); EN.g(420, e.color & 0xffffff); }
        EN.g(100, sub);
    };
    const pt = (c0, p) => { EN.g(c0, expNum(p[0])); EN.g(c0 + 10, expNum(p[1])); EN.g(c0 + 20, expNum(p[2] || 0)); };
    let count = 0;
    const usedLayers = new Set(['0']);
    // 2a) bản ghi phẳng
    list.forEach(e => {
        usedLayers.add(e.layer);
        count++;
        if (e.t === 'LINE') { common('LINE', e, 'AcDbLine'); pt(10, e.p[0]); pt(11, e.p[1]); }
        else if (e.t === 'LWPOLY') {
            if (e.pts.length < 2) { count--; return; }
            common('LWPOLYLINE', e, 'AcDbPolyline'); EN.g(90, e.pts.length); EN.g(70, e.closed ? 1 : 0); EN.g(43, 0);
            e.pts.forEach(p => { EN.g(10, expNum(p[0])); EN.g(20, expNum(p[1])); });
        }
        else if (e.t === 'CIRCLE') { common('CIRCLE', e, 'AcDbCircle'); EN.g(10, expNum(e.cx)); EN.g(20, expNum(e.cy)); EN.g(30, expNum(e.cz || 0)); EN.g(40, expNum(e.r)); }
        else if (e.t === 'POINT') { common('POINT', e, 'AcDbPoint'); EN.g(10, expNum(e.x)); EN.g(20, expNum(e.y)); EN.g(30, expNum(e.z)); }
        else if (e.t === '3DFACE') { common('3DFACE', e, 'AcDbFace'); e.p.forEach((p, i) => pt(10 + i, p)); }
        else if (e.t === 'SOLID') { common('SOLID', e, 'AcDbTrace'); e.p.forEach((p, i) => pt(10 + i, p)); }
        else if (e.t === 'TEXT') {
            common('TEXT', e, 'AcDbText'); EN.g(10, expNum(e.x)); EN.g(20, expNum(e.y)); EN.g(30, expNum(e.z || 0)); EN.g(40, expNum(e.h || 2.5)); EN.g(1, e.text);
            EN.g(50, expNum(e.rot || 0)); EN.g(7, 'Standard'); EN.g(72, e.ha || 0);
            if ((e.ha || 0) !== 0 || (e.va || 0) !== 0) { EN.g(11, expNum(e.x)); EN.g(21, expNum(e.y)); EN.g(31, expNum(e.z || 0)); }
            EN.g(100, 'AcDbText'); EN.g(73, e.va || 0);
        }
        else if (e.t === 'MTEXT') {
            common('MTEXT', e, 'AcDbMText'); EN.g(10, expNum(e.x)); EN.g(20, expNum(e.y)); EN.g(30, expNum(e.z || 0)); EN.g(40, expNum(e.h || 2.5)); EN.g(41, 0);
            const ap = [[7, 8, 9], [4, 5, 6], [1, 2, 3]]; // [va: 1=dưới,2=giữa,3=trên][ha: 0=trái,1=giữa,2=phải]
            EN.g(71, (ap[(e.va === 3 ? 2 : (e.va === 1 ? 0 : 1))][e.ha || 0] || 5)); EN.g(72, 1);
            EN.g(1, e.text.replace(/\n/g, '\\P')); EN.g(7, 'Standard'); EN.g(50, expNum(e.rot || 0));
        }
    });
    // 2b) đối tượng gốc của bản vẽ nhập (giữ nguyên block, dimension, cung, ellipse, spline...)
    const unsupported = {};
    if (dxf) json.forEach(i => {
        const e = dxf.entities[i];
        usedLayers.add(e.layer || '0');
        const before = EN.a.length;
        const ok = expWriteJson(EN, ctx, e, MS);
        if (ok) count++; else { EN.a.length = before; unsupported[e.type] = (unsupported[e.type] || 0) + 1; }
    });
    // ---- định nghĩa block (đệ quy theo INSERT/DIMENSION) ----
    const BL = new DxfLines(), BR = new DxfLines();
    const brHandles = new Map();
    while (ctx.queue.length) {
        const name = ctx.queue.shift(), blk = blocks[name];
        if (!blk || /^\*(Model_Space|Paper_Space)/i.test(name)) continue;
        const brH = nh(), bn = expBlockName(name);
        brHandles.set(name, brH);
        const flags = (blk.type || 0) & (1 | 2 | 4 | 8 | 16 | 32 | 64);
        const isXref = (flags & 4) !== 0 || (flags & 8) !== 0;
        BR.g(0, 'BLOCK_RECORD'); BR.g(5, brH); BR.g(330, H.BR); BR.g(100, 'AcDbSymbolTableRecord'); BR.g(100, 'AcDbBlockTableRecord'); BR.g(2, bn); BR.g(340, 0); BR.g(70, 0); BR.g(280, 1); BR.g(281, 0);
        BL.g(0, 'BLOCK'); BL.g(5, nh()); BL.g(330, brH); BL.g(100, 'AcDbEntity'); BL.g(8, expLayerName((blk.layer) || '0')); BL.g(100, 'AcDbBlockBegin');
        BL.g(2, bn); BL.g(70, flags & ~2); BL.g(10, expNum(blk.position && blk.position.x)); BL.g(20, expNum(blk.position && blk.position.y)); BL.g(30, expNum(blk.position && blk.position.z));
        BL.g(3, bn); BL.g(1, isXref ? (blk.xrefPath || '') : '');
        if (!isXref) (blk.entities || []).forEach(be => {
            if (be.inPaperSpace) return;
            usedLayers.add(be.layer || '0');
            const b4 = BL.a.length;
            if (!expWriteJson(BL, ctx, be, brH)) { BL.a.length = b4; unsupported[be.type] = (unsupported[be.type] || 0) + 1; }
        });
        BL.g(0, 'ENDBLK'); BL.g(5, nh()); BL.g(330, brH); BL.g(100, 'AcDbEntity'); BL.g(8, expLayerName((blk.layer) || '0')); BL.g(100, 'AcDbBlockEnd');
    }
    Object.keys(unsupported).forEach(k => { skipped[k] = (skipped[k] || 0) + unsupported[k]; });

    // ---- layer / kiểu nét ----
    layers.forEach((l, n) => usedLayers.add(n));
    const layerInfo = n => {
        const l = layers.get(n);
        if (l) return l;
        const base = n.replace(/_CHU$/, '');
        const cols = { THOAT_NUOC: 0xffffff, CAP_NUOC: 0xff00ff, ALIGNMENT: 0xffff00, CORRIDOR: 0x808080, SURFACE: 0x4a4a4a };
        return { name: n, color: cols[base] !== undefined ? cols[base] : 0xffffff, aci: null, on: true, frozen: false, locked: false, plot: true, linetype: 'Continuous', lineweight: -3 };
    };
    const ltUsed = new Map();
    const addLt = lt => {
        lt = String(lt || '');
        if (!lt || /^(continuous|bylayer|byblock)$/i.test(lt) || ltUsed.has(lt)) return;
        let pat = null, desc = lt;
        const def = (typeof impLinetypes !== 'undefined') ? impLinetypes.get(lt.toUpperCase()) : null;
        if (def && def.pattern.length >= 2) { pat = def.pattern; desc = def.desc || lt; } else if (typeof presetPattern === 'function') pat = presetPattern(lt);
        if (pat && pat.length >= 2) ltUsed.set(lt, { pattern: pat, desc });
    };
    usedLayers.forEach(n => addLt(layerInfo(n).linetype));
    ctx.ltNeeded.forEach(addLt);
    const LT = new DxfLines();
    ltUsed.forEach((v, n) => {
        LT.g(0, 'LTYPE'); LT.g(5, nh()); LT.g(330, H.LT); LT.g(100, 'AcDbSymbolTableRecord'); LT.g(100, 'AcDbLinetypeTableRecord');
        LT.g(2, n); LT.g(70, 0); LT.g(3, v.desc); LT.g(72, 65); LT.g(73, v.pattern.length); LT.g(40, expNum(v.pattern.reduce((s, x) => s + Math.abs(x), 0)));
        v.pattern.forEach(x => { LT.g(49, expNum(x)); LT.g(74, 0); });
    });
    const LY = new DxfLines();
    let layerCount = 0;
    usedLayers.forEach(n => {
        const nm = expLayerName(n);
        if (nm === '0' || nm.toUpperCase() === 'DEFPOINTS') return; // đã có trong khung
        const l = layerInfo(n), flags = (l.frozen ? 1 : 0) | (l.locked ? 4 : 0);
        const aci = (l.aci && l.aci > 0 && l.aci < 256) ? l.aci : expAci(l.color);
        LY.g(0, 'LAYER'); LY.g(5, nh()); LY.g(330, H.LAYER); LY.g(100, 'AcDbSymbolTableRecord'); LY.g(100, 'AcDbLayerTableRecord');
        LY.g(2, nm); LY.g(70, flags); LY.g(62, l.on === false ? -aci : aci);
        if (!l.aci) LY.g(420, l.color & 0xffffff);
        LY.g(6, ltUsed.has(l.linetype) ? l.linetype : 'Continuous');
        LY.g(290, l.plot === false ? 0 : 1); LY.g(370, l.lineweight === undefined ? -3 : l.lineweight);
        LY.g(390, H.PLOTSTYLE); LY.g(347, H.MATERIAL);
        layerCount++;
    });

    // ---- điền khung ----
    const fill = (txt, key, content) => txt.replace(new RegExp('(^|\\n)@@' + key + '@@(?=\\n|$)'), (m, p) => content ? p + content : '');
    let text = T.text;
    text = text.replace('@@HANDSEED@@', (hnd + 16).toString(16).toUpperCase());
    text = text.replace('@@LTSCALE@@', expNum(typeof impLtScale !== 'undefined' ? impLtScale : 1));
    text = text.replace('@@CLAYER@@', expLayerName(typeof currentLayerName !== 'undefined' ? currentLayerName : '0'));
    text = text.replace('@@LT_COUNT@@', String(T.N0.LT + ltUsed.size));
    text = text.replace('@@LAYER_COUNT@@', String(T.N0.LAYER + layerCount));
    text = text.replace('@@BR_COUNT@@', String(T.N0.BR + brHandles.size));
    text = fill(text, 'LT_RECS', LT.text()); text = fill(text, 'LAYER_RECS', LY.text()); text = fill(text, 'BR_RECS', BR.text());
    text = fill(text, 'BLOCKS', BL.text()); text = fill(text, 'ENTITIES', EN.text());
    text = text.replace(/\r?\n/g, '\r\n') + '\r\n';
    return { text, count, skipped, layers: usedLayers.size, blocks: brHandles.size };
}

// ------------------------------------------------------------------------------------------
// 3) Hộp thoại lưu + tải file
// ------------------------------------------------------------------------------------------
function expDownload(data, filename, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: mime || 'application/octet-stream' }));
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function expOpenDialog(fmt) {
    let el = document.getElementById('exp-dialog');
    if (el) el.remove();
    const baseName = ((typeof importSession !== 'undefined' && importSession && importSession.filename) ? importSession.filename.replace(/\.(dwg|dxf)$/i, '') : 'ban-ve') + '-luu';
    el = document.createElement('div');
    el.id = 'exp-dialog';
    el.className = 'pn-setup';
    el.innerHTML = `<div class="pn-setup-title">💾 Lưu bản vẽ</div>
        <div class="pn-setup-grid">
            <label>Định dạng</label><select id="exp-fmt"><option value="dxf"${fmt === 'dxf' ? ' selected' : ''}>DXF (AutoCAD 2013+, mở được ở mọi phần mềm CAD)</option><option value="dwg"${fmt === 'dwg' ? ' selected' : ''}>DWG (thử nghiệm)</option></select>
            <label>Phiên bản DWG</label><select id="exp-ver"><option value="6">AutoCAD 2018+ (AC1032)</option><option value="5">AutoCAD 2013 (AC1027)</option><option value="4">AutoCAD 2010 (AC1024)</option><option value="3">AutoCAD 2007 (AC1021)</option><option value="2">AutoCAD 2004 (AC1018)</option><option value="1">AutoCAD 2000 (AC1015)</option></select>
            <label>Tên file</label><input id="exp-name" type="text" value="${baseName}">
            <label>Nội dung</label><div style="line-height:1.7">
                <label><input type="checkbox" id="exp-ents" checked> Đối tượng đã vẽ / đã chọn-sửa, trắc dọc đã đặt</label><br>
                <label><input type="checkbox" id="exp-imp" checked> Bản vẽ nhập (giữ block, dimension, hình gốc) + chữ</label><br>
                <label><input type="checkbox" id="exp-net" checked> Mạng lưới cấp thoát nước (mặt bằng)</label><br>
                <label><input type="checkbox" id="exp-grd" checked> San nền (lưới ô, biên, nhãn khối lượng)</label><br>
                <label><input type="checkbox" id="exp-srf"> Surface (3DFACE)</label>
                <label style="margin-left:12px"><input type="checkbox" id="exp-cor"> Corridor / nút giao (3DFACE)</label></div>
        </div>
        <div class="pn-setup-note" id="exp-note">Lưu cả bảng Layer (màu, kiểu nét, độ dày, khoá/đóng băng). Toạ độ trả về hệ toạ độ của bản vẽ gốc. DXF dùng cấu trúc chuẩn của AutoCAD; DWG được ghi từ chính DXF này bằng bộ ghi WebAssembly — nếu AutoCAD báo cần "Recover", hãy dùng DXF rồi SAVEAS sang DWG trong AutoCAD.</div>
        <div class="pn-setup-btns"><button id="exp-ok">💾 Lưu</button><button id="exp-cancel">Huỷ</button></div>`;
    document.body.appendChild(el);
    const g = id => document.getElementById(id);
    const sync = () => { g('exp-ver').disabled = g('exp-fmt').value !== 'dwg'; };
    g('exp-fmt').addEventListener('change', sync); sync();
    g('exp-cancel').onclick = () => el.remove();
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
    g('exp-ok').onclick = async () => {
        const o = { entities: g('exp-ents').checked, imported: g('exp-imp').checked, networks: g('exp-net').checked, grading: g('exp-grd').checked, surface: g('exp-srf').checked, corridor: g('exp-cor').checked };
        const name = (g('exp-name').value || 'ban-ve').replace(/[\\/:*?"<>|]+/g, '_'), f = g('exp-fmt').value, ver = parseInt(g('exp-ver').value, 10);
        g('exp-ok').disabled = true; g('exp-note').textContent = 'Đang dựng file...';
        await new Promise(r => setTimeout(r, 30));
        try { await expSave(f, name, o, ver); el.remove(); } catch (err) { g('exp-note').textContent = 'Lỗi: ' + err.message; g('exp-ok').disabled = false; console.error(err); }
    };
}
async function expSave(fmt, name, opts, dwgVersion) {
    const r = expBuildDxf(opts);
    const skippedTxt = Object.keys(r.skipped).length ? ` (chưa lưu: ${Object.entries(r.skipped).map(([k, v]) => `${k} ×${v}`).join(', ')})` : '';
    const blkTxt = r.blocks ? `, ${r.blocks} block` : '';
    if (fmt === 'dxf') {
        expDownload(new TextEncoder().encode(r.text), name + '.dxf', 'application/dxf');
        setCommandText(`Command: Đã lưu ${name}.dxf — ${r.count.toLocaleString()} đối tượng${blkTxt}, ${r.layers} layer${skippedTxt}.`);
        return r;
    }
    if (typeof DwgWasm === 'undefined' || !DwgWasm.fromDxf) throw new Error('Chưa có bộ ghi DWG (thiếu wasm/dwg_bridge.wasm bản mới).');
    const res = await DwgWasm.fromDxf(r.text, dwgVersion || 6);
    expDownload(res.bytes, name + '.dwg', 'application/acad');
    setCommandText(`Command: Đã lưu ${name}.dwg — ${res.entityCount.toLocaleString()} đối tượng${blkTxt}${skippedTxt}. Nên mở thử trong AutoCAD; nếu cần Recover hãy dùng DXF.`);
    return r;
}
// Ctrl+S: mở hộp thoại lưu DXF
window.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); ev.stopImmediatePropagation(); expOpenDialog('dxf'); }
}, true);
