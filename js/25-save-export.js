/* =========================================================================================
 * LƯU / XUẤT BẢN VẼ: DXF (văn bản, AC1027 = AutoCAD 2013+, UTF-8) và DWG (ghi bằng WebAssembly từ chính DXF này)
 *
 *  Nội dung được lưu:
 *   - Đối tượng tự vẽ & đã chuyển đổi: LINE, đa tuyến (LWPOLYLINE), đường tròn (CIRCLE), chữ (TEXT/MTEXT, có màu, góc quay),
 *     điểm cao độ (POINT + chữ cao độ), Alignment (đa tuyến tim), trắc dọc đã đặt lên bản vẽ.
 *   - Hình học nhập từ DXF/DWG còn lại (chưa chuyển thành đối tượng tự vẽ) + nhãn chữ nhập còn lại. Cung/ellipse/spline
 *     được lưu dưới dạng đa tuyến xấp xỉ (đã chia nhỏ khi nhập).
 *   - Mạng lưới cấp thoát nước (mặt bằng: cống/ống dạng dải, hố ga, phụ kiện, nhãn) trên layer THOAT_NUOC, CAP_NUOC (và _CHU cho chữ).
 *   - Tuỳ chọn: Surface (3DFACE), Corridor (3DFACE mặt thiết kế).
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
const expNum = v => (Math.abs(v) < 1e-12 ? '0' : String(+v.toFixed(6)));
const expLayerName = n => String(n || '0').replace(/\|/g, '$0$').replace(/[<>\/\\":;?*,=`]/g, '_').slice(0, 255) || '0';

function expOffset() { return (typeof importedModel !== 'undefined' && importedModel && importedModel.off) ? importedModel.off : { x: 0, y: 0 }; }

// ------------------------------------------------------------------------------------------
// 1) Gom nội dung bản vẽ thành danh sách mô tả đối tượng (toạ độ tuyệt đối)
// ------------------------------------------------------------------------------------------
function expCollect(opts) {
    opts = Object.assign({ entities: true, imported: true, networks: true, surface: false, corridor: false }, opts || {});
    const off = expOffset(), L = [], skipped = {};
    const ab = (x, y) => [x + off.x, y + off.y];
    const layerColor = n => { const l = layers.get(n); return l ? l.color : 0xffffff; };
    const addTxt = (layer, color, x, y, z, h, rot, text, ha, va) => L.push({ t: text.indexOf('\n') !== -1 ? 'MTEXT' : 'TEXT', layer, color, x, y, z, h, rot, text, ha, va });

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
                addTxt(layer, col, a[0], a[1], 0, getTextSpriteHeight(o), (o.material.rotation || 0) * 180 / Math.PI, o.userData.text || '', 1, 2);
            } else if (e.type === 'POINT' && o.userData.pointXY) {
                const a = ab(o.userData.pointXY.x, o.userData.pointXY.y), z = o.userData.elevation || 0;
                L.push({ t: 'POINT', layer, color: base, x: a[0], y: a[1], z });
                addTxt(layer, base, a[0] + 0.4, a[1] + 0.4, 0, 1.0, 0, (+z).toFixed(2), 0, 0);
            } else if (e.type === 'ALIGNMENT' && o.userData.boundaryPts && typeof buildAlignmentPath === 'function') {
                const info = o.userData.alignmentInfo || {};
                const { path } = buildAlignmentPath(o.userData.boundaryPts, info.radius || 0);
                L.push({ t: 'LWPOLY', layer: layer === '0' ? 'ALIGNMENT' : layer, color: null, pts: path.map(p => ab(p.x, p.y).concat([0])), closed: false });
            } else if (e.type === 'CORRIDOR' && opts.corridor && o.userData.designTris) {
                const t = o.userData.designTris;
                for (let i = 0; i < t.length; i += 9) {
                    const A = ab(t[i], t[i + 1]), B = ab(t[i + 3], t[i + 4]), C = ab(t[i + 6], t[i + 7]);
                    L.push({ t: '3DFACE', layer: 'CORRIDOR', color: null, p: [[A[0], A[1], t[i + 2]], [B[0], B[1], t[i + 5]], [C[0], C[1], t[i + 8]], [C[0], C[1], t[i + 8]]] });
                }
            } else if (['CORRIDOR', 'SURFACE', 'PROFILEVIEW', 'SECTIONVIEW', 'INTERSECTION'].indexOf(e.type) === -1 || e.type === 'CORRIDOR') {
                if (!(e.type === 'CORRIDOR')) skipped[e.type] = (skipped[e.type] || 0) + 1;
            }
        });
    }
    if (opts.imported && typeof importedModel !== 'undefined' && importedModel) {
        importedModel.items.forEach(it => {
            if (it.promoted) return;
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
            if (t.promoted) return;
            const a = ab(t.position.x, t.position.y), lyr = layers.get(t.layer);
            const ha = t.fx === 0 ? 0 : (t.fx === -1 ? 2 : 1), va = t.fy === 0 ? 3 : (t.fy === -1 ? 1 : (t.fy === -0.5 ? 2 : 0));
            const col = t.color != null ? t.color : null;
            addTxt(t.layer, col, a[0], a[1], 0, t.height || 2.5, t.rotation || 0, t.text, ha, va);
        });
    }
    let keepSel = null, netRebuilt = false;
    if (opts.networks && typeof pnGroup !== 'undefined' && pnGroup) {
        keepSel = pnSel; pnSel = null; netRebuilt = true; pnRebuildGraphics(); // xuất không kèm màu vàng của đối tượng đang chọn
        pnGroup.updateMatrixWorld(true);
        pnGroup.traverse(o => {
            const u = o.userData || {};
            const lay = u.pnLayer || 'MANG_LUOI';
            if (o.isSprite && u.pnText) {
                const p = new THREE.Vector3(); o.getWorldPosition(p);
                const a = ab(p.x, p.y), cx = u.pnCx === undefined ? 0.5 : u.pnCx, cy = u.pnCy === undefined ? 0.5 : u.pnCy;
                addTxt(lay + '_CHU', u.pnColor, a[0], a[1], 0, u.pnH, (u.pnRot || 0) * 180 / Math.PI, u.pnText, cx < 0.25 ? 0 : (cx > 0.75 ? 2 : 1), cy < 0.25 ? 1 : (cy > 0.75 ? 3 : 2));
            } else if (o.isMesh && u.pnQuad) {
                const pa = o.geometry.attributes.position, q = [];
                for (let i = 0; i < 4; i++) { const a = ab(pa.getX(i), pa.getY(i)); q.push([a[0], a[1], 0]); }
                L.push({ t: 'SOLID', layer: lay, color: u.pnColor, p: [q[0], q[1], q[3], q[2]] });
            } else if ((o.isLine || o.isLineLoop) && u.pnColor !== undefined) {
                const pa = o.geometry.attributes.position, pts = [];
                for (let i = 0; i < pa.count; i++) { const a = ab(pa.getX(i), pa.getY(i)); pts.push([a[0], a[1], 0]); }
                L.push({ t: 'LWPOLY', layer: lay, color: u.pnColor, pts, closed: !!o.isLineLoop });
            }
        });
    }
    if (netRebuilt) { pnSel = keepSel; pnRebuildGraphics(); }
    if (opts.surface && typeof currentSurface !== 'undefined' && currentSurface && currentSurface.userData.triangulation) {
        const { points, triangles } = currentSurface.userData.triangulation;
        triangles.forEach(tri => {
            const P = tri.map(i => { const p = points[i], a = ab(p.x, p.y); return [a[0], a[1], p.z]; });
            L.push({ t: '3DFACE', layer: 'SURFACE', color: null, p: [P[0], P[1], P[2], P[2]] });
        });
    }
    return { list: L, skipped, off };
}

// ------------------------------------------------------------------------------------------
// 2) Ghi DXF
// ------------------------------------------------------------------------------------------
function expBuildDxf(opts) {
    const { list, skipped } = expCollect(opts);
    let hnd = 0x30;
    const nh = () => (hnd++).toString(16).toUpperCase();
    const out = [];
    const g = (c, v) => { out.push(String(c).padStart(3, ' ')); out.push(String(v)); };
    const MS = nh(), PS = nh(), TBL = {};
    ['LTYPE', 'LAYER', 'STYLE', 'APPID', 'BLOCK_RECORD'].forEach(n => { TBL[n] = nh(); });

    // ---- layer đã dùng ----
    const usedLayers = new Set(['0']);
    list.forEach(e => usedLayers.add(e.layer));
    layers.forEach((l, n) => usedLayers.add(n));
    const layerInfo = n => {
        const l = layers.get(n);
        if (l) return l;
        const base = n.replace(/_CHU$/, '');
        const cols = { THOAT_NUOC: 0xffffff, CAP_NUOC: 0xff00ff, ALIGNMENT: 0xffff00, CORRIDOR: 0x808080, SURFACE: 0x4a4a4a };
        return { name: n, color: cols[base] !== undefined ? cols[base] : 0xffffff, aci: null, on: true, frozen: false, locked: false, plot: true, linetype: 'Continuous', lineweight: -3 };
    };
    // ---- kiểu nét đã dùng ----
    const ltUsed = new Map();
    usedLayers.forEach(n => {
        const lt = String(layerInfo(n).linetype || 'Continuous');
        if (!/^(continuous|bylayer|byblock)$/i.test(lt)) {
            let pat = null;
            const def = (typeof impLinetypes !== 'undefined') ? impLinetypes.get(lt.toUpperCase()) : null;
            if (def && def.pattern.length) pat = def.pattern; else if (typeof presetPattern === 'function') { const pp = presetPattern(lt); if (pp) pat = pp; }
            if (pat) ltUsed.set(lt, { pattern: pat, desc: (def && def.desc) || lt });
        }
    });

    // ================= HEADER =================
    const head = [];
    const gh = (c, v) => { head.push(String(c).padStart(3, ' ')); head.push(String(v)); };
    gh(0, 'SECTION'); gh(2, 'HEADER');
    gh(9, '$ACADVER'); gh(1, 'AC1027');
    gh(9, '$INSUNITS'); gh(70, 6);
    gh(9, '$MEASUREMENT'); gh(70, 1);
    gh(9, '$LTSCALE'); gh(40, expNum(typeof impLtScale !== 'undefined' ? impLtScale : 1));
    gh(9, '$CLAYER'); gh(8, expLayerName(typeof currentLayerName !== 'undefined' ? currentLayerName : '0'));
    // $HANDSEED được ghi sau cùng (cần biết handle lớn nhất)

    // ================= TABLES =================
    const tab = [];
    const gt = (c, v) => { tab.push(String(c).padStart(3, ' ')); tab.push(String(v)); };
    gt(0, 'SECTION'); gt(2, 'TABLES');
    // LTYPE
    gt(0, 'TABLE'); gt(2, 'LTYPE'); gt(5, TBL.LTYPE); gt(330, 0); gt(100, 'AcDbSymbolTable'); gt(70, 3 + ltUsed.size);
    [['ByBlock', 'Linetype by block'], ['ByLayer', 'Linetype by layer'], ['Continuous', 'Solid line']].forEach(([n, d]) => {
        gt(0, 'LTYPE'); gt(5, nh()); gt(330, TBL.LTYPE); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbLinetypeTableRecord');
        gt(2, n); gt(70, 0); gt(3, d); gt(72, 65); gt(73, 0); gt(40, 0);
    });
    ltUsed.forEach((v, n) => {
        const scale = 1; // định nghĩa nét lưu theo đơn vị bản vẽ, $LTSCALE áp lúc hiển thị
        gt(0, 'LTYPE'); gt(5, nh()); gt(330, TBL.LTYPE); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbLinetypeTableRecord');
        gt(2, n); gt(70, 0); gt(3, v.desc); gt(72, 65); gt(73, v.pattern.length); gt(40, expNum(v.pattern.reduce((s, x) => s + Math.abs(x * scale), 0)));
        v.pattern.forEach(x => { gt(49, expNum(x * scale)); gt(74, 0); });
    });
    gt(0, 'ENDTAB');
    // LAYER
    gt(0, 'TABLE'); gt(2, 'LAYER'); gt(5, TBL.LAYER); gt(330, 0); gt(100, 'AcDbSymbolTable'); gt(70, usedLayers.size);
    usedLayers.forEach(n => {
        const l = layerInfo(n), flags = (l.frozen ? 1 : 0) | (l.locked ? 4 : 0);
        gt(0, 'LAYER'); gt(5, nh()); gt(330, TBL.LAYER); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbLayerTableRecord');
        gt(2, expLayerName(n)); gt(70, flags);
        const aci = (l.aci && l.aci > 0 && l.aci < 256) ? l.aci : expAci(l.color);
        gt(62, l.on === false ? -aci : aci);
        if (!l.aci) gt(420, l.color & 0xffffff);
        gt(6, /^(continuous|bylayer|byblock)$/i.test(l.linetype || '') || !ltUsed.has(l.linetype) ? 'Continuous' : l.linetype);
        gt(290, l.plot === false ? 0 : 1);
        gt(370, l.lineweight === undefined ? -3 : l.lineweight);
    });
    gt(0, 'ENDTAB');
    // STYLE (Arial để hiển thị đúng chữ tiếng Việt)
    gt(0, 'TABLE'); gt(2, 'STYLE'); gt(5, TBL.STYLE); gt(330, 0); gt(100, 'AcDbSymbolTable'); gt(70, 1);
    gt(0, 'STYLE'); gt(5, nh()); gt(330, TBL.STYLE); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbTextStyleTableRecord');
    gt(2, 'Standard'); gt(70, 0); gt(40, 0); gt(41, 1); gt(50, 0); gt(71, 0); gt(42, 2.5); gt(3, 'arial.ttf'); gt(4, '');
    gt(0, 'ENDTAB');
    // APPID
    gt(0, 'TABLE'); gt(2, 'APPID'); gt(5, TBL.APPID); gt(330, 0); gt(100, 'AcDbSymbolTable'); gt(70, 1);
    gt(0, 'APPID'); gt(5, nh()); gt(330, TBL.APPID); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbRegAppTableRecord'); gt(2, 'ACAD'); gt(70, 0);
    gt(0, 'ENDTAB');
    // BLOCK_RECORD
    gt(0, 'TABLE'); gt(2, 'BLOCK_RECORD'); gt(5, TBL.BLOCK_RECORD); gt(330, 0); gt(100, 'AcDbSymbolTable'); gt(70, 2);
    [['*Model_Space', MS], ['*Paper_Space', PS]].forEach(([n, h]) => { gt(0, 'BLOCK_RECORD'); gt(5, h); gt(330, TBL.BLOCK_RECORD); gt(100, 'AcDbSymbolTableRecord'); gt(100, 'AcDbBlockTableRecord'); gt(2, n); });
    gt(0, 'ENDTAB'); gt(0, 'ENDSEC');

    // ================= BLOCKS =================
    const blk = [];
    const gb = (c, v) => { blk.push(String(c).padStart(3, ' ')); blk.push(String(v)); };
    gb(0, 'SECTION'); gb(2, 'BLOCKS');
    [['*Model_Space', MS], ['*Paper_Space', PS]].forEach(([n, h]) => {
        gb(0, 'BLOCK'); gb(5, nh()); gb(330, h); gb(100, 'AcDbEntity'); gb(8, '0'); gb(100, 'AcDbBlockBegin'); gb(2, n); gb(70, 0); gb(10, 0); gb(20, 0); gb(30, 0); gb(3, n); gb(1, '');
        gb(0, 'ENDBLK'); gb(5, nh()); gb(330, h); gb(100, 'AcDbEntity'); gb(8, '0'); gb(100, 'AcDbBlockEnd');
    });
    gb(0, 'ENDSEC');

    // ================= ENTITIES =================
    const ent = [];
    const ge = (c, v) => { ent.push(String(c).padStart(3, ' ')); ent.push(String(v)); };
    ge(0, 'SECTION'); ge(2, 'ENTITIES');
    const common = (type, e, sub) => {
        ge(0, type); ge(5, nh()); ge(330, MS); ge(100, 'AcDbEntity'); ge(8, expLayerName(e.layer));
        if (e.color !== null && e.color !== undefined) { ge(62, expAci(e.color)); ge(420, e.color & 0xffffff); }
        ge(100, sub);
    };
    const pt = (c0, p) => { ge(c0, expNum(p[0])); ge(c0 + 10, expNum(p[1])); ge(c0 + 20, expNum(p[2] || 0)); };
    let count = 0;
    list.forEach(e => {
        count++;
        if (e.t === 'LINE') { common('LINE', e, 'AcDbLine'); pt(10, e.p[0]); pt(11, e.p[1]); }
        else if (e.t === 'LWPOLY') {
            if (e.pts.length < 2) { count--; return; }
            common('LWPOLYLINE', e, 'AcDbPolyline'); ge(90, e.pts.length); ge(70, e.closed ? 1 : 0); ge(43, 0);
            e.pts.forEach(p => { ge(10, expNum(p[0])); ge(20, expNum(p[1])); });
        }
        else if (e.t === 'CIRCLE') { common('CIRCLE', e, 'AcDbCircle'); ge(10, expNum(e.cx)); ge(20, expNum(e.cy)); ge(30, expNum(e.cz || 0)); ge(40, expNum(e.r)); }
        else if (e.t === 'POINT') { common('POINT', e, 'AcDbPoint'); ge(10, expNum(e.x)); ge(20, expNum(e.y)); ge(30, expNum(e.z)); }
        else if (e.t === '3DFACE') { common('3DFACE', e, 'AcDbFace'); e.p.forEach((p, i) => pt(10 + i, p)); }
        else if (e.t === 'SOLID') { common('SOLID', e, 'AcDbTrace'); e.p.forEach((p, i) => pt(10 + i, p)); }
        else if (e.t === 'TEXT') {
            common('TEXT', e, 'AcDbText'); ge(10, expNum(e.x)); ge(20, expNum(e.y)); ge(30, expNum(e.z || 0)); ge(40, expNum(e.h || 2.5)); ge(1, e.text);
            ge(50, expNum(e.rot || 0)); ge(7, 'Standard');
            ge(72, e.ha || 0);
            if ((e.ha || 0) !== 0 || (e.va || 0) !== 0) { ge(11, expNum(e.x)); ge(21, expNum(e.y)); ge(31, expNum(e.z || 0)); }
            ge(100, 'AcDbText'); ge(73, e.va || 0);
        }
        else if (e.t === 'MTEXT') {
            common('MTEXT', e, 'AcDbMText'); ge(10, expNum(e.x)); ge(20, expNum(e.y)); ge(30, expNum(e.z || 0)); ge(40, expNum(e.h || 2.5)); ge(41, 0);
            const ap = [[7, 8, 9], [4, 5, 6], [1, 2, 3]]; // [va: 1=dưới,2=giữa,3=trên][ha: 0=trái,1=giữa,2=phải]
            ge(71, (ap[(e.va === 3 ? 2 : (e.va === 1 ? 0 : 1))][e.ha || 0] || 5)); ge(72, 1);
            ge(1, e.text.replace(/\n/g, '\\P')); ge(7, 'Standard'); ge(50, expNum(e.rot || 0));
        }
    });
    ge(0, 'ENDSEC');

    const tail = [];
    tail.push('  0', 'EOF');
    const hs = []; hs.push('  9', '$HANDSEED', '  5', (hnd + 16).toString(16).toUpperCase(), '  0', 'ENDSEC');
    const text = head.concat(hs, tab, blk, ent, tail).join('\r\n') + '\r\n';
    return { text, count, skipped, layers: usedLayers.size };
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
                <label><input type="checkbox" id="exp-imp" checked> Bản vẽ nhập (phần còn lại) + chữ</label><br>
                <label><input type="checkbox" id="exp-net" checked> Mạng lưới cấp thoát nước (mặt bằng)</label><br>
                <label><input type="checkbox" id="exp-srf"> Surface (3DFACE)</label>
                <label style="margin-left:12px"><input type="checkbox" id="exp-cor"> Corridor (3DFACE)</label></div>
        </div>
        <div class="pn-setup-note" id="exp-note">Lưu cả bảng Layer (màu, kiểu nét, độ dày, khoá/đóng băng). Toạ độ trả về hệ toạ độ của bản vẽ gốc. DWG được ghi từ chính DXF này bằng bộ ghi WebAssembly — nên kiểm tra mở lại trong AutoCAD; nếu có sự cố hãy dùng DXF.</div>
        <div class="pn-setup-btns"><button id="exp-ok">💾 Lưu</button><button id="exp-cancel">Huỷ</button></div>`;
    document.body.appendChild(el);
    const g = id => document.getElementById(id);
    const sync = () => { g('exp-ver').disabled = g('exp-fmt').value !== 'dwg'; };
    g('exp-fmt').addEventListener('change', sync); sync();
    g('exp-cancel').onclick = () => el.remove();
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
    g('exp-ok').onclick = async () => {
        const o = { entities: g('exp-ents').checked, imported: g('exp-imp').checked, networks: g('exp-net').checked, surface: g('exp-srf').checked, corridor: g('exp-cor').checked };
        const name = (g('exp-name').value || 'ban-ve').replace(/[\\/:*?"<>|]+/g, '_'), f = g('exp-fmt').value, ver = parseInt(g('exp-ver').value, 10);
        g('exp-ok').disabled = true; g('exp-note').textContent = 'Đang dựng file...';
        await new Promise(r => setTimeout(r, 30));
        try { await expSave(f, name, o, ver); el.remove(); } catch (err) { g('exp-note').textContent = 'Lỗi: ' + err.message; g('exp-ok').disabled = false; console.error(err); }
    };
}
async function expSave(fmt, name, opts, dwgVersion) {
    const r = expBuildDxf(opts);
    const skippedTxt = Object.keys(r.skipped).length ? ` (chưa lưu: ${Object.entries(r.skipped).map(([k, v]) => `${k} ×${v}`).join(', ')})` : '';
    if (fmt === 'dxf') {
        expDownload(new TextEncoder().encode(r.text), name + '.dxf', 'application/dxf');
        setCommandText(`Command: Đã lưu ${name}.dxf — ${r.count.toLocaleString()} đối tượng, ${r.layers} layer${skippedTxt}.`);
        return r;
    }
    if (typeof DwgWasm === 'undefined' || !DwgWasm.fromDxf) throw new Error('Chưa có bộ ghi DWG (thiếu wasm/dwg_bridge.wasm bản mới).');
    const res = await DwgWasm.fromDxf(r.text, dwgVersion || 6);
    expDownload(res.bytes, name + '.dwg', 'application/acad');
    setCommandText(`Command: Đã lưu ${name}.dwg — ${res.entityCount.toLocaleString()} đối tượng${skippedTxt}. Nên mở thử trong AutoCAD; nếu lỗi hãy dùng DXF.`);
    return r;
}
// Ctrl+S: mở hộp thoại lưu DXF
window.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); ev.stopImmediatePropagation(); expOpenDialog('dxf'); }
}, true);
