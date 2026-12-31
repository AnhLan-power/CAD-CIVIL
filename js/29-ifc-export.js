/* =========================================================================================
 * XUẤT IFC4 (mô hình BIM)
 *
 *  - Ống/cống: IfcPipeSegment (hình trụ đùn theo trục ống nghiêng, có đường kính, chiều dày thành, vật liệu, độ dốc, cao độ đáy/đỉnh).
 *  - Hố ga: IfcDistributionChamberElement (MANHOLE) — khối hộp/trụ từ đáy ga tới đỉnh ga (kích thước thật, hố lắng cặn).
 *  - Phụ kiện: IfcValve (van, xả cặn, xả khí), IfcPipeFitting (tê, co, côn, bịt, mối nối), IfcFireSuppressionTerminal (trụ cứu hoả),
 *    IfcFlowMeter (đồng hồ). Mỗi tuyến là 1 IfcDistributionSystem (DRAINAGE / WATERSUPPLY).
 *  - Đường (Corridor, nút giao): IfcCivilElement dạng lưới tam giác (IfcTriangulatedFaceSet) theo màu vật liệu, cao độ THẬT.
 *  - Địa hình: IfcGeographicElement (TERRAIN) từ Surface tự nhiên; mặt thiết kế: IfcCivilElement.
 *  - Thuộc tính (Pset "CAD_Civil"), vật liệu (IfcMaterial), màu hiển thị (IfcSurfaceStyle), IfcMapConversion (toạ độ bản vẽ gốc).
 *  Đơn vị: mét. Toạ độ trong file = toạ độ cảnh của app (gần gốc); IfcMapConversion cộng lại toạ độ bản vẽ gốc (VD VN2000).
 * ========================================================================================= */

const IFC_B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function ifcGuid() {
    const b = new Uint8Array(16); (self.crypto || window.crypto).getRandomValues(b);
    let n = 0n; b.forEach(x => { n = (n << 8n) | BigInt(x); });
    let s = ''; for (let i = 0; i < 22; i++) { s = IFC_B64[Number(n & 63n)] + s; n >>= 6n; }
    return s.length === 22 ? s : s.padStart(22, '0');
}
const ifcF = v => { v = +v; if (!isFinite(v)) v = 0; if (Math.abs(v) < 1e-9) return '0.'; const s = String(+v.toFixed(6)); return /[.eE]/.test(s) ? s : s + '.'; };
/** Chuỗi IFC (STEP): ký tự ngoài ASCII mã hoá \X2\....\X0\ */
function ifcS(str) {
    str = String(str === undefined || str === null ? '' : str).replace(/\\/g, '\\\\').replace(/'/g, "''");
    let out = '', run = '';
    const flush = () => { if (run) { out += '\\X2\\' + run + '\\X0\\'; run = ''; } };
    for (const ch of str) {
        const cp = ch.codePointAt(0);
        if (cp >= 32 && cp < 127) { flush(); out += ch; }
        else if (cp < 0x10000) run += cp.toString(16).toUpperCase().padStart(4, '0');
        else { const hi = 0xD800 + ((cp - 0x10000) >> 10), lo = 0xDC00 + ((cp - 0x10000) & 0x3ff); run += hi.toString(16).toUpperCase() + lo.toString(16).toUpperCase(); }
    }
    flush();
    return "'" + out + "'";
}

class IfcFile {
    constructor() { this.lines = []; this.n = 0; }
    add(body) { this.n++; this.lines.push('#' + this.n + '=' + body + ';'); return '#' + this.n; }
}

function ifcBuild(opts) {
    opts = Object.assign({ networks: true, corridors: true, natural: true, design: true, grading: true, name: 'CAD Civil — Mô hình hạ tầng' }, opts || {});
    const F = new IfcFile(), add = b => F.add(b), off = expOffset();
    const stats = { pipes: 0, manholes: 0, fittings: 0, civil: 0, terrain: 0, tris: 0, earth: 0 };

    // ---- bối cảnh, đơn vị, dự án, công trường ----
    const pt = (x, y, z) => add(`IFCCARTESIANPOINT((${ifcF(x)},${ifcF(y)},${ifcF(z)}))`);
    const dir = (x, y, z) => add(`IFCDIRECTION((${ifcF(x)},${ifcF(y)},${ifcF(z)}))`);
    const origin = pt(0, 0, 0), dZ = dir(0, 0, 1), dX = dir(1, 0, 0);
    const world = add(`IFCAXIS2PLACEMENT3D(${origin},${dZ},${dX})`);
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`);
    const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
    const uLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`), uArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`), uVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`), uAng = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
    const units = add(`IFCUNITASSIGNMENT((${uLen},${uArea},${uVol},${uAng}))`);
    const project = add(`IFCPROJECT('${ifcGuid()}',$,${ifcS(opts.name)},$,$,$,$,(${ctx}),${units})`);
    const crs = add(`IFCPROJECTEDCRS(${ifcS('Toạ độ bản vẽ (VN-2000 / hệ toạ độ của bản vẽ gốc)')},$,$,$,$,$,${uLen})`);
    add(`IFCMAPCONVERSION(${ctx},${crs},${ifcF(off.x)},${ifcF(off.y)},0.,1.,0.,$)`);
    const sitePl = add(`IFCLOCALPLACEMENT($,${world})`);
    const site = add(`IFCSITE('${ifcGuid()}',$,${ifcS('Khu vực dự án')},$,$,${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`);
    add(`IFCRELAGGREGATES('${ifcGuid()}',$,$,$,${project},(${site}))`);

    // ---- tiện ích ----
    const styleCache = new Map(), matCache = new Map(), matUsers = new Map();
    const style = rgb => {
        if (styleCache.has(rgb)) return styleCache.get(rgb);
        const c = add(`IFCCOLOURRGB($,${ifcF(((rgb >> 16) & 255) / 255)},${ifcF(((rgb >> 8) & 255) / 255)},${ifcF((rgb & 255) / 255)})`);
        const r = add(`IFCSURFACESTYLERENDERING(${c},$,$,$,$,$,$,$,.NOTDEFINED.)`);
        const s = add(`IFCSURFACESTYLE(${ifcS('M' + rgb.toString(16))},.BOTH.,(${r}))`);
        styleCache.set(rgb, s); return s;
    };
    const place = (x, y, z, axis, ref) => {
        const loc = pt(x, y, z), ax = dir(axis[0], axis[1], axis[2]), rf = dir(ref[0], ref[1], ref[2]);
        return add(`IFCLOCALPLACEMENT(${sitePl},${add(`IFCAXIS2PLACEMENT3D(${loc},${ax},${rf})`)})`);
    };
    const prop = (name, val) => {
        let v;
        if (typeof val === 'number') v = `IFCREAL(${ifcF(val)})`; else v = `IFCLABEL(${ifcS(val)})`;
        return add(`IFCPROPERTYSINGLEVALUE(${ifcS(name)},$,${v},$)`);
    };
    const pset = (elem, props) => {
        const ids = Object.keys(props).filter(k => props[k] !== undefined && props[k] !== null && props[k] !== '').map(k => prop(k, props[k]));
        if (!ids.length) return;
        const ps = add(`IFCPROPERTYSET('${ifcGuid()}',$,'CAD_Civil',$,(${ids.join(',')}))`);
        add(`IFCRELDEFINESBYPROPERTIES('${ifcGuid()}',$,$,$,(${elem}),${ps})`);
    };
    const material = (elem, name) => {
        if (!name) return;
        if (!matCache.has(name)) { matCache.set(name, add(`IFCMATERIAL(${ifcS(name)},$,$)`)); matUsers.set(name, []); }
        matUsers.get(name).push(elem);
    };
    const productShape = (items, repType) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','${repType}',(${items.join(',')}))`)}))`);
    const extrude = (profile, depth, rgb, z0) => {
        const org = z0 ? pt(0, 0, z0) : origin;
        const s = add(`IFCEXTRUDEDAREASOLID(${profile},${add(`IFCAXIS2PLACEMENT3D(${org},$,$)`)},${dZ},${ifcF(depth)})`);
        if (rgb !== undefined) add(`IFCSTYLEDITEM(${s},(${style(rgb)}),$)`);
        return s;
    };
    const elements = [];            // tất cả phần tử, để gán vào công trường
    const systems = [];
    const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

    // ---- mạng lưới cấp thoát nước ----
    if (opts.networks && typeof pipeNets !== 'undefined') pipeNets.forEach(net => {
        if (net.nodes.length < 2) return;
        pnCompute(net);
        const members = [], drain = net.kind === 'drain';
        m3dNetParts(net).forEach(p => {
            if (p.kind === 'pipe') {
                const d = unit([p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]]);
                const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
                if (len < 1e-6) return;
                let ref = Math.abs(d[2]) > 0.999 ? [1, 0, 0] : unit([-d[1], d[0], 0]);
                const prof = p.wall > 0 ? add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,${ifcF(p.R)},${ifcF(p.wall)})`) : add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${ifcF(p.R)})`);
                const shape = productShape([extrude(prof, len, p.color)], 'SweptSolid');
                const e = add(`IFCPIPESEGMENT('${ifcGuid()}',$,${ifcS(p.name)},${ifcS(drain ? 'Cống thoát nước' : 'Ống cấp nước')},$,${place(p.a[0], p.a[1], p.a[2], d, ref)},${shape},$,${drain ? '.CULVERT.' : '.RIGIDSEGMENT.'})`);
                pset(e, { 'Tuyến': net.name, 'Loại mạng': drain ? 'Thoát nước' : 'Cấp nước', 'Đường kính danh định DN (mm)': p.dn, 'Vật liệu': p.material, 'Dài (m)': p.length, 'Dài hình học (m)': len, 'Độ dốc (%)': p.slope,
                    'Cao độ đáy đầu (m)': p.invA, 'Cao độ đáy cuối (m)': p.invB, 'Cao độ đỉnh đầu (m)': p.invA + p.dn / 1000, 'Cao độ đỉnh cuối (m)': p.invB + p.dn / 1000, 'Chiều dày thành (m)': p.wall, 'Lớp cặn (m)': p.silt });
                material(e, p.material); members.push(e); elements.push(e); stats.pipes++;
            } else if (p.kind === 'manhole') {
                const H = Math.max(0.05, p.zTop - p.zBottom), T = p.T || 0;
                let shape;
                if (T > 1e-9) {   // thân hố ga rỗng (profile rỗng, dày = thành) + bản đáy
                    const slab = Math.min(T, H * 0.5);
                    const outer = p.round ? add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${ifcF(p.Wo / 2)})`) : add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${ifcF(p.Lo)},${ifcF(p.Wo)})`);
                    const hollow = p.round ? add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,${ifcF(p.Wo / 2)},${ifcF(T)})`) : add(`IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,$,${ifcF(p.Lo)},${ifcF(p.Wo)},${ifcF(T)},$,$)`);
                    shape = productShape([extrude(outer, slab, p.color), extrude(hollow, Math.max(0.01, H - slab), p.color, slab)], 'SweptSolid');
                } else {
                    const prof = p.round ? add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${ifcF(p.W / 2)})`) : add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${ifcF(p.L)},${ifcF(p.W)})`);
                    shape = productShape([extrude(prof, H, p.color)], 'SweptSolid');
                }
                const e = add(`IFCDISTRIBUTIONCHAMBERELEMENT('${ifcGuid()}',$,${ifcS(p.name)},${ifcS('Hố ga')},$,${place(p.x, p.y, p.zBottom, [0, 0, 1], [Math.cos(p.angle), Math.sin(p.angle), 0])},${shape},$,.MANHOLE.)`);
                pset(e, { 'Tuyến': net.name, 'Cao độ đỉnh ga (m)': p.zTop, 'Cao độ đáy ga (m)': p.zBottom, 'Chiều cao ga (m)': p.zTop - p.zBottom, 'Hố lắng cặn (m)': p.sump,
                    'Rộng lòng (m)': p.W, 'Dài lòng (m)': p.L, 'Chiều dày thành (m)': p.T || 0, 'Rộng ngoài (m)': p.Wo, 'Dài ngoài (m)': p.Lo, 'Dạng': p.round ? 'Tròn' : 'Vuông/chữ nhật', 'Đáy cống vào (m)': p.invIn === null ? undefined : p.invIn, 'Đáy cống ra (m)': p.invOut === null ? undefined : p.invOut });
                material(e, 'BTCT'); members.push(e); elements.push(e); stats.manholes++;
            } else if (p.kind === 'fitting') {
                // phụ kiện: hình học chi tiết (thân, bích, bu lông, nắp, tay quay...) gộp theo màu thành các lưới tam giác; đặt theo vị trí + hướng ống
                const items = [];
                p.model.parts.forEach(q => {
                    const n = q.pos.length / 3, pts = []; for (let k = 0; k < n; k++) pts.push(`(${ifcF(q.pos[3 * k])},${ifcF(q.pos[3 * k + 1])},${ifcF(q.pos[3 * k + 2])})`);
                    const faces = []; for (let k = 0; k + 2 < q.index.length; k += 3) faces.push(`(${q.index[k] + 1},${q.index[k + 1] + 1},${q.index[k + 2] + 1})`);
                    const fs = add(`IFCTRIANGULATEDFACESET(${add(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}))`)},$,$,(${faces.join(',')}),$)`);
                    add(`IFCSTYLEDITEM(${fs},(${style(q.color)}),$)`); items.push(fs); stats.tris += faces.length;
                });
                const shape = productShape(items, 'Tessellation');
                const pl = place(p.x, p.y, p.zc, [0, 0, 1], [Math.cos(p.angle), Math.sin(p.angle), 0]);
                const nm = p.bend ? 'Co tại điểm gãy' : PN_FITTINGS[p.type] ? PN_FITTINGS[p.type].name : (p.type === 'elbow' ? 'Co' : 'Măng sông');
                const g = `'${ifcGuid()}',$,${ifcS(p.name)},${ifcS(p.label || nm)},$,${pl},${shape},$`;
                let e;
                if (p.type === 'valve') e = add(`IFCVALVE(${g},.ISOLATING.)`);
                else if (p.type === 'wash') e = add(`IFCVALVE(${g},.FLUSHING.)`);
                else if (p.type === 'air') e = add(`IFCVALVE(${g},.AIRRELEASE.)`);
                else if (p.type === 'hydrant') e = add(`IFCFIRESUPPRESSIONTERMINAL(${g},.FIREHYDRANT.)`);
                else if (p.type === 'meter') e = add(`IFCFLOWMETER(${g},.WATERMETER.)`);
                else e = add(`IFCPIPEFITTING(${g},${{ tee: '.JUNCTION.', elbow: '.BEND.', coupling: '.CONNECTOR.', reducer: '.TRANSITION.', cap: '.OBSTRUCTION.' }[p.type] || '.USERDEFINED.'})`);
                const defl = p.defl ? Math.abs(p.defl) * 180 / Math.PI : undefined;
                pset(e, { 'Tuyến': net.name, 'Loại phụ kiện': nm, 'DN (mm)': p.dn, 'DN nhánh / DN2 (mm)': p.dn2, 'Vật liệu': p.material, 'Góc gãy (độ)': defl === undefined ? undefined : Math.round(defl * 100) / 100, 'Ghi chú': p.label });
                material(e, p.material);
                members.push(e); elements.push(e); stats.fittings++;
            }
        });
        if (members.length) {
            const sys = add(`IFCDISTRIBUTIONSYSTEM('${ifcGuid()}',$,${ifcS(net.name)},${ifcS(drain ? 'Hệ thống thoát nước' : 'Hệ thống cấp nước')},$,$,${drain ? '.DRAINAGE.' : '.WATERSUPPLY.'})`);
            add(`IFCRELASSIGNSTOGROUP('${ifcGuid()}',$,$,$,(${members.join(',')}),$,${sys})`);
            systems.push(sys);
        }
    });

    // ---- lưới tam giác (đường, địa hình) ----
    const tessellated = (groups /* Map(rgb -> flat xyz) */, className, name, descr, predefined) => {
        const items = []; let tris = 0;
        groups.forEach((arr, rgb) => {
            const idx = new Map(), pts = [], faces = [];
            for (let i = 0; i + 8 < arr.length; i += 9) {
                const f = [];
                for (let k = 0; k < 3; k++) {
                    const x = arr[i + 3 * k], y = arr[i + 3 * k + 1], z = arr[i + 3 * k + 2], key = Math.round(x * 1e4) + ',' + Math.round(y * 1e4) + ',' + Math.round(z * 1e4);
                    let id = idx.get(key); if (id === undefined) { id = pts.length + 1; idx.set(key, id); pts.push(`(${ifcF(x)},${ifcF(y)},${ifcF(z)})`); }
                    f.push(id);
                }
                if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) { faces.push(`(${f.join(',')})`); tris++; }
            }
            if (!faces.length) return;
            const pl = add(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}))`);
            const fs = add(`IFCTRIANGULATEDFACESET(${pl},$,$,(${faces.join(',')}),$)`);
            add(`IFCSTYLEDITEM(${fs},(${style(rgb)}),$)`);
            items.push(fs);
        });
        if (!items.length) return null;
        const shape = productShape(items, 'Tessellation');
        const g = `'${ifcGuid()}',$,${ifcS(name)},${ifcS(descr)},$,${sitePl},${shape},$`;
        const e = className === 'IFCGEOGRAPHICELEMENT' ? add(`IFCGEOGRAPHICELEMENT(${g},${predefined})`) : add(`IFCCIVILELEMENT(${g})`);
        stats.tris += tris; elements.push(e);
        return e;
    };
    if (opts.corridors && typeof m3dPrepareReal === 'function') {
        m3dPrepareReal();
        try {
            entities.forEach(e => {
                if (e.type !== 'CORRIDOR' && e.type !== 'INTERSECTION') return;
                const groups = m3dRealCache.get(e.id); if (!groups) return;
                const nm = e.type === 'CORRIDOR' ? ('Đường — ' + ((e.object.userData.corridorInfo || {}).alignmentName || 'Corridor ' + e.id)) : 'Nút giao';
                const el = tessellated(groups, 'IFCCIVILELEMENT', nm, e.type === 'CORRIDOR' ? 'Khối đường (Corridor) theo vật liệu' : 'Nút giao', null);
                if (el) { pset(el, { 'Nguồn': 'CAD Civil', 'Loại': e.type === 'CORRIDOR' ? 'Corridor' : 'Intersection' }); stats.civil++; }
            });
        } finally { m3dReleaseReal(); }
    }
    const regGroups = s => { const m = new Map(); m.set(s.kind === 'natural' ? 0x8d6e63 : 0x607d8b, Array.from(s.tris)); return m; };
    if (typeof surfaceRegistry !== 'undefined') surfaceRegistry.forEach(s => {
        if (s.kind === 'natural' && opts.natural) { const el = tessellated(regGroups(s), 'IFCGEOGRAPHICELEMENT', s.name, 'Địa hình tự nhiên', '.TERRAIN.'); if (el) stats.terrain++; }
        if (s.kind === 'design' && opts.design) { const el = tessellated(regGroups(s), 'IFCCIVILELEMENT', s.name, 'Mặt thiết kế', null); if (el) stats.civil++; }
    });

    // ---- khối san nền: mỗi ô 1-2 khối kín (đắp / đào) kèm thông tin; mỗi khu là 1 IfcGroup ----
    if (opts.grading && typeof gradingZones !== 'undefined' && typeof grSolids === 'function') gradingZones.forEach(z => {
        const C = z.calc || grCompute(z), members = [], f2 = v => Math.round(v * 100) / 100;
        const qto = (elem, q) => {
            const ids = [];
            if (q.area !== undefined) ids.push(add(`IFCQUANTITYAREA('Area',$,$,${ifcF(q.area)},$)`));
            if (q.vol !== undefined) ids.push(add(`IFCQUANTITYVOLUME('Volume',$,$,${ifcF(q.vol)},$)`));
            if (q.h !== undefined) ids.push(add(`IFCQUANTITYLENGTH('AverageHeight',$,$,${ifcF(q.h)},$)`));
            if (!ids.length) return;
            const eq = add(`IFCELEMENTQUANTITY('${ifcGuid()}',$,'BaseQuantities',$,$,(${ids.join(',')}))`);
            add(`IFCRELDEFINESBYPROPERTIES('${ifcGuid()}',$,$,$,(${elem}),${eq})`);
        };
        grSolids(z).forEach(sd => {
            const n = sd.pos.length / 3, pts = []; for (let i = 0; i < n; i++) pts.push(`(${ifcF(sd.pos[3 * i])},${ifcF(sd.pos[3 * i + 1])},${ifcF(sd.pos[3 * i + 2])})`);
            const faces = []; for (let i = 0; i + 2 < sd.index.length; i += 3) faces.push(`(${sd.index[i] + 1},${sd.index[i + 1] + 1},${sd.index[i + 2] + 1})`);
            const pl = add(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}))`), fs = add(`IFCTRIANGULATEDFACESET(${pl},$,.T.,(${faces.join(',')}),$)`);
            add(`IFCSTYLEDITEM(${fs},(${style(GR3D_COLOR[sd.kind])}),$)`);
            const fillK = sd.kind === 'fill', c = sd.cell, kindName = fillK ? 'Đắp' : 'Đào';
            const el = add(`IFCCIVILELEMENT('${ifcGuid()}',$,${ifcS('Ô ' + c.name + ' — ' + kindName + (sd.part ? ' (' + sd.part + ')' : ''))},${ifcS('Khối san nền ' + kindName.toLowerCase() + ' — ' + z.name)},${ifcS(fillK ? 'Earthworks Fill' : 'Earthworks Cut')},${sitePl},${productShape([fs], 'Tessellation')},$)`);
            pset(el, { 'Khu san nền': z.name, 'Tên ô': c.name, 'Hàng': c.rowName, 'Cột': c.col, 'Loại': kindName, 'Diện tích (m2)': f2(sd.area), 'Chênh cao trung bình (m)': f2(sd.h),
                'Khối lượng (m3)': f2(sd.vol), 'Khối lượng × K (m3)': fillK ? f2(sd.vol * (z.K || 1)) : undefined, 'Hệ số đầm nén K': fillK ? (z.K || 1) : undefined,
                'Ô': c.full ? 'Đủ ô' : 'Cắt theo biên', 'Ô lẫn đào-đắp': c.mixed ? 'Có' : 'Không', 'Cạnh ô X (m)': z.cellX, 'Cạnh ô Y (m)': z.cellY,
                'Chênh cao tại 4 nút (m)': c.corners.map(f2).join(' / ') });
            qto(el, { area: sd.area, vol: sd.vol, h: sd.h });
            material(el, fillK ? 'Đất đắp' : 'Đất đào');
            members.push(el); elements.push(el); stats.earth++;
        });
        if (members.length) {
            const T = C.total, grp = add(`IFCGROUP('${ifcGuid()}',$,${ifcS(z.name)},${ifcS('Khu san nền theo lưới ô vuông')},${ifcS('Khu san nền')})`);
            add(`IFCRELASSIGNSTOGROUP('${ifcGuid()}',$,$,$,(${members.join(',')}),$,${grp})`);
            pset(grp, { 'Số ô': C.cells.length, 'Cạnh ô X (m)': z.cellX, 'Cạnh ô Y (m)': z.cellY, 'Góc xoay lưới (độ)': z.theta,
                'Tổng diện tích (m2)': f2(T.area), 'Diện tích đào (m2)': f2(T.cutArea), 'Diện tích đắp (m2)': f2(T.fillArea), 'Khối lượng đào (m3)': f2(T.cutVol), 'Khối lượng đắp (m3)': f2(T.fillVol),
                'Hệ số đầm nén K': z.K || 1, 'Khối lượng đắp × K (m3)': f2(C.fillVolK), 'Bóc hữu cơ dày (m)': z.organic.t, 'Bóc hữu cơ diện tích (m2)': f2(C.organic.area), 'Bóc hữu cơ khối lượng (m3)': f2(C.organic.vol),
                'Chế độ cao độ thiết kế': { flat: 'Mặt phẳng', plane: 'Mặt nghiêng', surface: 'Surface thiết kế' }[z.designMode] });
        }
    });

    // ---- gán vào công trường, vật liệu ----
    if (elements.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${ifcGuid()}',$,$,$,(${elements.join(',')}),${site})`);
    matUsers.forEach((els, name) => add(`IFCRELASSOCIATESMATERIAL('${ifcGuid()}',$,$,$,(${els.join(',')}),${matCache.get(name)})`));

    const now = new Date().toISOString().slice(0, 19);
    const header = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME(${ifcS('mo-hinh-ha-tang.ifc')},'${now}',(${ifcS('CAD Civil')}),(${ifcS('CAD Civil web')}),'CAD Civil web','CAD Civil web','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
    return { text: header + F.lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n', stats, entities: F.n };
}

// ------------------------------------------------------------------------------------------
// Hộp thoại xuất IFC
// ------------------------------------------------------------------------------------------
function ifcOpenDialog() {
    let el = document.getElementById('ifc-dialog'); if (el) el.remove();
    const hasNet = typeof pipeNets !== 'undefined' && pipeNets.length > 0, hasCor = Array.from(entities.values()).some(e => e.type === 'CORRIDOR' || e.type === 'INTERSECTION');
    const hasGr = typeof gradingZones !== 'undefined' && gradingZones.length > 0;
    const nat = typeof surfaceRegistry !== 'undefined' && surfaceRegistry.some(s => s.kind === 'natural'), des = typeof surfaceRegistry !== 'undefined' && surfaceRegistry.some(s => s.kind === 'design');
    el = document.createElement('div'); el.id = 'ifc-dialog'; el.className = 'pn-setup';
    el.innerHTML = `<div class="pn-setup-title">🏗 Xuất mô hình BIM (IFC4)</div>
        <div class="pn-setup-grid">
            <label>Tên file</label><input id="ifc-name" type="text" value="mo-hinh-ha-tang">
            <label>Nội dung</label><div style="line-height:1.7">
                <label><input type="checkbox" id="ifc-net" ${hasNet ? 'checked' : 'disabled'}> Mạng lưới cấp thoát nước (ống, cống, hố ga, phụ kiện)</label><br>
                <label><input type="checkbox" id="ifc-cor" ${hasCor ? 'checked' : 'disabled'}> Đường (Corridor, nút giao)</label><br>
                <label><input type="checkbox" id="ifc-nat" ${nat ? 'checked' : 'disabled'}> Địa hình tự nhiên (Surface tự nhiên)</label><br>
                <label><input type="checkbox" id="ifc-des" ${des ? 'checked' : 'disabled'}> Mặt thiết kế (Surface thiết kế)</label><br>
                <label><input type="checkbox" id="ifc-grd" ${hasGr ? 'checked' : 'disabled'}> Khối san nền (đào / đắp từng ô, kèm khối lượng)</label></div>
        </div>
        <div class="pn-setup-note">Cao độ THẬT (không phóng đại). Toạ độ trong IFC gần gốc, kèm IfcMapConversion để đưa về toạ độ bản vẽ gốc. Mỗi ống/cống/hố ga/phụ kiện có thuộc tính (DN, vật liệu, độ dốc, cao độ đáy/đỉnh…). Mở được bằng BIMvision, Solibri, Navisworks, Revit (Link IFC), FreeCAD…</div>
        <div class="pn-setup-btns"><button id="ifc-ok">🏗 Xuất IFC</button><button id="ifc-cancel">Huỷ</button></div>`;
    document.body.appendChild(el);
    const g = id => document.getElementById(id);
    g('ifc-cancel').onclick = () => el.remove();
    el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') el.remove(); });
    g('ifc-ok').onclick = async () => {
        g('ifc-ok').disabled = true; await new Promise(r => setTimeout(r, 30));
        try {
            const r = ifcBuild({ networks: g('ifc-net').checked, corridors: g('ifc-cor').checked, natural: g('ifc-nat').checked, design: g('ifc-des').checked, grading: g('ifc-grd').checked });
            expDownload(new TextEncoder().encode(r.text), (g('ifc-name').value || 'mo-hinh-ha-tang').replace(/[\\/:*?"<>|]+/g, '_') + '.ifc', 'application/x-step');
            const s = r.stats;
            setCommandText(`Command: Đã xuất IFC4 — ${s.pipes} ống/cống, ${s.manholes} hố ga, ${s.fittings} phụ kiện, ${s.civil} khối đường/mặt thiết kế, ${s.terrain} địa hình, ${s.earth} khối san nền (${s.tris.toLocaleString()} tam giác).`);
            el.remove();
        } catch (err) { console.error(err); g('ifc-ok').disabled = false; setCommandText('Command: Lỗi xuất IFC: ' + err.message); }
    };
}
