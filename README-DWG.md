# Mở file DWG trong app (không cần server)

App đọc DWG **ngay trong trình duyệt**: Rust (thư viện `acadrust`) biên dịch ra WebAssembly,
đổi DWG → DXF rồi đưa vào đúng luồng nhập DXF sẵn có. Hỗ trợ DWG R2000 → R2018 (AC1015 … AC1032).

## Cấu trúc thư mục khi tải lên GitHub (giữ nguyên)

```
index.html
style.css
js/            01-… đến 14-… (như cũ) + 15-dwg-wasm.js + 16-import-model.js + 17-xref-manager.js + 18-text-edit.js   ← MỚI
wasm/
  dwg_bridge.wasm                                         ← MỚI (đã build sẵn, ~1,2 MB)
dwg-bridge/    mã nguồn Rust (chỉ cần khi muốn build lại)
```

Chỉ cần `index.html`, `js/`, `wasm/` là chạy. Thư mục `dwg-bridge/` là mã nguồn để cậu build lại khi cần.

## Chạy thử trên máy

Không mở trực tiếp `index.html` bằng đường dẫn `file://` (trình duyệt chặn nạp WebAssembly). Chạy:

```
python -m http.server 8000      # trong thư mục chứa index.html
# rồi mở http://localhost:8000
```

Trên GitHub Pages thì chạy bình thường (Pages phục vụ `.wasm` đúng kiểu `application/wasm`).

## Build lại file .wasm (tuỳ chọn)

Cần Rust ≥ 1.85 (cài từ rustup.rs):

```
rustup target add wasm32-unknown-unknown
cd dwg-bridge
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/dwg_bridge.wasm ../wasm/
```

Chạy test (đọc/ghi vòng kín qua các đời DWG): `cargo test --release`

Lưu ý: file `.wasm` đi kèm được build trong môi trường thử nghiệm bằng Rust 1.91 (Ubuntu) với `-Zbuild-std`;
đường build bằng rustup ở trên là cách chuẩn nhưng chưa được kiểm thử ở đó.

## Khi mở file DWG

- Dòng Command hiển thị số đối tượng đọc được và số cảnh báo; chi tiết cảnh báo xem ở Console (F12).
- Chế độ "failsafe" luôn bật: file bị lệch/hỏng một phần vẫn cố cứu phần đọc được.
- Nếu file làm bộ đọc dừng đột ngột, app báo lỗi (không treo) — khi đó xuất file sang DXF từ AutoCAD/Civil 3D.

## Nhập bản vẽ (DXF/DWG) — `js/16-import-model.js`

- **Hiển thị:** LINE, LWPOLYLINE/POLYLINE (có cung bulge, đa tuyến đóng), ARC, CIRCLE, ELLIPSE, SPLINE, 3DFACE, SOLID,
  HATCH (vẽ đường biên, chưa tô màu), khối INSERT (lồng nhau, tỉ lệ/xoay/mảng), DIMENSION, TEXT/MTEXT/ATTRIB.
  POINT có cao độ và chữ số được dùng làm điểm cao độ cho Surface.
- **Chữ:** hiển thị theo chiều cao chữ thật (to/nhỏ theo zoom như AutoCAD, tự ẩn khi quá nhỏ), xoay theo góc của chữ;
  bỏ mã định dạng MTEXT; chữ dùng font **VNI** (VD "MAËT BAÈNG") được đổi về Unicode. Font TCVN3 (.Vn...) chưa hỗ trợ.
- **Chọn đối tượng:** click / Window / Crossing chọn được cả đối tượng nhập. Đối tượng được chọn sẽ chuyển thành đối tượng
  tự vẽ thông thường (dùng được Erase/Move/Copy/Rotate/Scale/Offset...).
- **Báo cáo:** dòng Command và bảng Properties liệt kê loại đối tượng chưa hỗ trợ, khối không có dữ liệu (xref chưa nhúng),
  đối tượng bị bỏ qua vì nằm quá xa cụm bản vẽ chính.
- **Chưa hỗ trợ:** tô màu HATCH, MLEADER/LEADER, ảnh nền (IMAGE), solid 3D; xref phải được nạp qua bảng XR (lệnh XR).

## Quản lý xref — lệnh XR (`js/17-xref-manager.js`)

- Gõ **X** rồi **R** (hoặc `XREF`) rồi Enter, hoặc tab **Insert → External References**, để mở bảng quản lý xref giống AutoCAD.
- Nhận diện xref trong DWG/DXF (khối có cờ xref hoặc khối rỗng bị chèn), hiển thị: tên, trạng thái (Loaded / Not found), loại,
  số lần chèn, đường dẫn lưu, file đã nạp; xref lồng trong xref hiển thị thụt vào.
- Trình duyệt không đọc được đường dẫn trên máy (VD `D:\...`), nên: **Nạp từ thư mục…** (chọn cả thư mục chứa xref) hoặc
  **Nạp file xref…** — app tự ghép theo tên file, kể cả xref lồng. **Đổi file…** gán file khác cho 1 xref.
- **Attach…** thêm xref mới (chèn tại 0,0, tỉ lệ 1, góc 0); **Reload** đọc lại file; **Detach** gỡ xref khỏi bản vẽ.
- Hình học xref nằm đúng vị trí chèn, lớp đặt tên `TênXref|TênLớp`. Đổi xref không làm mất khung nhìn hay các đối tượng đã sửa.
- Bản vẽ chính không có hình (chỉ chứa xref) vẫn mở được: bảng XR tự hiện để nạp file.
- File xref DWG được đọc bằng cùng bộ đọc WebAssembly; chưa hỗ trợ tự tìm theo đường dẫn tuyệt đối trên máy.

## Chọn và sửa chữ / cao độ (`js/18-text-edit.js`)

- Click / Window / Crossing chọn được cả **chữ nhập từ DXF/DWG** (TEXT, MTEXT).
  - Chữ thường → đối tượng **TEXT** (giữ chiều cao thật, góc quay, nhiều dòng).
  - Chữ **số khảo sát** (cao độ) → điểm khảo sát **POINT**: sửa Z, dùng cho Surface như điểm thường (không bị tính trùng).
- **Double-click** chữ để sửa nội dung ngay tại chỗ; double-click điểm cao độ để sửa Z (Enter lưu, Esc huỷ). Có Undo/Redo.
- Bảng **Properties** của TEXT có thêm Chiều cao chữ và Góc quay (gõ `\n` để xuống dòng).
- Sau khi sửa cao độ, nếu đã tạo Surface thì tạo lại Surface để cập nhật.

## Layer giống AutoCAD (`js/19-layer-model.js`)

- Bảng **Layer Properties Manager** có đủ cột: S., Name, On, Freeze, Lock, Plot, Color, Linetype, Lineweight, Transparency,
  Description; có ô Search, nút New Layer, chân bảng "All: N layers displayed of M total layers".
- Khi nhập DXF/DWG, app đọc **toàn bộ bảng LAYER/LTYPE** (kể cả layer chưa dùng): màu ACI và màu RGB (true color), kiểu nét,
  độ dày nét, trong suốt, cờ đóng băng/khoá/tắt/không in, mô tả; xref có layer dạng `TênXref|TênLớp`.
- **Áp lên bản vẽ:** màu layer, màu riêng từng đối tượng (ByLayer / ByBlock / ACI / RGB), kiểu nét (DASHED, PHANTOM... theo định
  nghĩa trong file × LTSCALE), độ trong suốt, bật/tắt/đóng băng. Chữ lấy màu layer. Có ô **LTSCALE** để chỉnh độ dài nét đứt.
- Chỉnh trực tiếp trong bảng: đổi màu (bảng chọn màu), kiểu nét, độ dày, trong suốt, mô tả, đổi tên, xoá layer.
  Layer đã chỉnh tay không bị ghi đè khi nạp thêm xref.
- Độ dày nét (Lineweight) được lưu và hiển thị trong bảng nhưng không vẽ nét dày trong khung nhìn (giống AutoCAD khi tắt LWDISPLAY).
- **Giới hạn của file DWG:** bộ đọc DWG không cung cấp độ trong suốt và mô tả layer (file DXF thì đọc đủ). Màu RGB của layer được
  giữ nhờ bước hậu xử lý trong `dwg-bridge/src/lib.rs` (cần dùng bản `wasm/dwg_bridge.wasm` mới).

## Bảng nổi (`js/20-floating-panels.js`)

- Toolspace, Layer Properties Manager, Surfaces, Points, Assembly, Properties: **kéo bằng thanh tiêu đề**, **đổi kích thước bằng
  góc dưới bên phải** (như bảng XR). Vị trí và kích thước được nhớ cho lần mở sau (xoá dữ liệu trình duyệt để về mặc định).

## Cấp thoát nước kiểu Việt Nam (`js/21-pipe-network.js`, `22-pipe-tools.js`, `23-pipe-profile.js`)

Tab **Cấp thoát nước** trên ribbon.

**Thoát nước (cống + hố ga)**
- *Tuyến thoát nước*: hộp thiết lập (tên tuyến, tiền tố hố ga `GT1.`, DN, độ dốc i%, độ phủ tối thiểu, cao độ đáy cống đầu tuyến — để trống thì tự tính theo độ phủ, độ sụt tại hố ga, nền hoàn thiện − tự nhiên) rồi click từng hố ga theo chiều dòng chảy.
  Enter / chuột phải / double-click: kết thúc; Backspace: bỏ điểm cuối. *Thêm hố ga*: click lên đoạn cống.
- Mỗi hố ga có: cao độ tự nhiên, nền hoàn thiện (= đỉnh ga), đáy ga, chiều cao ga, góc quay mặt bằng. Mỗi cống: DN, i%, L, đáy/đỉnh cống hai đầu
  (đỉnh = đáy + DN), độ phủ nhỏ nhất (cảnh báo nếu nhỏ hơn quy định). Đáy cống giảm theo L×i dọc tuyến, nối tiếp qua hố ga.
- Mặt bằng: ô vuông ký hiệu hố ga, chú thích tròn (tên) kèm cao độ đỉnh (đỏ) / đáy (xanh), nhãn cống `DN225-L=19.3M` và mũi tên dòng chảy.

**Cấp nước (ống + phụ kiện)**
- *Tuyến cấp nước*: DN, vật liệu, chiều sâu chôn ống; click các điểm gãy. Phụ kiện (Van, Tê, Co, TNCC, Đồng hồ, Bịt, Côn thu, Xả cặn, Xả khí):
  chọn nút rồi click lên tuyến ống — tự chèn điểm và chia đoạn, có chú thích dẫn tên (VD `VAN QUẢN LÝ DN50`, sửa được).
- Cao độ đáy ống = cao độ via hè − chiều sâu chôn; dốc dọc, khoảng cách lẻ/cộng dồn, góc quay mặt bằng tính tự động.

**Chung**
- Cao độ mặt đất lấy tự động từ **Surface (TIN)** đang có; chưa có thì nhập tay trong bảng quản lý (điểm chưa có số liệu được nội suy theo cọc).
- **Bảng quản lý**: chọn tuyến, sửa tên/thông số, từng hố ga/điểm (tên, cao độ, độ sụt, sâu chôn, phụ kiện, nhãn), từng đoạn (DN, i%, vật liệu); phóng tới điểm, xoá điểm/tuyến;
  click hố ga/cống/ống bằng công cụ Select sẽ chọn đúng dòng. **Lưu/Mở .json** để giữ mạng lưới (app chưa có chức năng lưu bản vẽ).
- **Trắc dọc (SVG)**: thoát nước 10 hàng (nền hoàn thiện, tự nhiên, đỉnh/đáy ga, đỉnh/đáy cống, chiều cao ga, L–DN–i, góc quay, tên hố ga);
  cấp nước 9 hàng (via hè, đáy ống, chiều sâu chôn, dốc dọc ô chéo, đường kính, khoảng cách lẻ/cộng dồn, tên cọc, góc quay).
  Chỉnh tỉ lệ X/Y, phóng to, nền trắng để in, xuất **SVG / PNG**.
- Giới hạn hiện tại: mỗi tuyến là 1 đường (chưa phân nhánh); chưa tính thuỷ lực (lưu lượng, vận tốc); chưa xuất trắc dọc ra DXF/DWG.

## Cập nhật thoát nước: Surface, hố ga, lắng cặn, trắc dọc lên bản vẽ

- **Surface tự nhiên / thiết kế** (`js/24-surface-registry.js`): Surface tạo từ điểm cao độ được đăng ký là *Surface tự nhiên*.
  Sau khi thiết kế Corridor, bấm **Tạo Surface thiết kế từ Corridor** trong bảng Surface (chọn sẵn Corridor nào thì chỉ dùng Corridor đó, không thì dùng tất cả):
  mặt trên của Corridor (cao độ thật) thành *Surface thiết kế*. Trong hộp thiết lập tuyến và bảng quản lý, chọn **Surface tự nhiên** (cao độ tự nhiên) và
  **Surface thiết kế** (nền hoàn thiện / đỉnh ga / via hè). Điểm nằm ngoài Surface thiết kế tự dùng tự nhiên + chênh lệch.
  Nếu Corridor tạo từ phiên bản cũ, hãy Rebuild Corridor một lần để lưu mặt thiết kế.
- **Kích thước hố ga**: rộng × dài (hoặc Ø nếu tròn), đặt chung cho tuyến và ghi đè riêng từng hố ga; ký hiệu trên mặt bằng và bề rộng hố ga trên trắc dọc theo kích thước thật.
- **Lắng cặn**: *Hố lắng cặn* dưới đáy cống thấp nhất của hố ga (đáy ga = đáy cống − hố lắng cặn; chung cho tuyến, ghi đè từng hố ga) và *Lớp cặn* trong từng đoạn cống
  (vẽ trên trắc dọc, có chú giải). Trắc dọc có thêm hàng "Chiều sâu lắng cặn".
- **Đưa trắc dọc lên bản vẽ**: nút **📌 Đưa lên bản vẽ** (bảng trắc dọc hoặc bảng quản lý), click điểm góc trên-trái. Trắc dọc thành các đối tượng CAD thật (đường, đa tuyến, chữ có màu) trên
  layer `TRAC_DOC`, `TRAC_DOC_NET_DUT`, `TRAC_DOC_CHU`, theo tỉ lệ bản vẽ hiện tại (chữ 2.5 mm giấy), chọn/dời/xoá được và Undo một lần.

## Lưu / xuất DXF và DWG (`js/25-save-export.js`)

- **Ctrl+S**, hoặc nút **Lưu DXF / Lưu DWG** ở tab Home → nhóm Files. Hộp thoại cho chọn nội dung: đối tượng đã vẽ/chuyển đổi, bản vẽ nhập (phần còn lại) + chữ,
  mạng lưới cấp thoát nước (mặt bằng), Surface (3DFACE), Corridor (3DFACE).
- **DXF** (AutoCAD 2013+, UTF-8): lưu layer (màu ACI + RGB, kiểu nét kèm định nghĩa, độ dày nét, khoá/đóng băng/tắt, in), LINE, LWPOLYLINE, CIRCLE, TEXT/MTEXT (có màu, góc quay), POINT,
  Alignment (đa tuyến), 3DFACE, SOLID. Toạ độ trả về hệ toạ độ của bản vẽ gốc. File đã kiểm tra bằng thư viện `ezdxf` (không có lỗi cấu trúc) và mở lại được trong app.
- **DWG** (thử nghiệm): ghi từ chính DXF bằng bộ ghi WebAssembly (`wasm/dwg_bridge.wasm`, chọn phiên bản 2000–2018+). Đã kiểm tra đọc lại đầy đủ đối tượng/layer/chữ,
  **nhưng chưa kiểm tra bằng AutoCAD** — nếu AutoCAD báo lỗi hãy dùng DXF.
- Giới hạn: cung/ellipse/spline nhập từ file được lưu dạng đa tuyến xấp xỉ; mặt tô HATCH chỉ lưu đường biên; màu RGB của **layer** khi lưu DWG bị đổi về màu ACI gần nhất
  (DXF giữ nguyên; màu riêng của từng đối tượng vẫn giữ RGB cả ở DWG); độ trong suốt/mô tả layer chưa lưu ra file.

## Cập nhật: DXF chuẩn AutoCAD, block & dimension, mở file mới, mô hình 3D và IFC

- **DXF chuẩn AutoCAD (`js/27-dxf-template.js`, `js/25-save-export.js`)**: file DXF giờ dựa trên khung R2013 do `ezdxf` ghi (loại file AutoCAD mở bình thường): đủ HEADER, CLASSES, TABLES
  (VPORT, LTYPE, LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD), BLOCKS, OBJECTS có layout. Trước đây thiếu các phần này nên AutoCAD báo "cần Recover".
  Khung được sinh bằng `tools/make_dxf_template.py`. Đã kiểm tra bằng `ezdxf` (0 lỗi) nhưng **chưa thử trực tiếp trong AutoCAD**; nếu vẫn báo lỗi, bấm Recover và gửi lại nội dung báo lỗi (hoặc file).
- **Block và dimension**: bản vẽ nhập được lưu lại đúng đối tượng gốc — `INSERT` + định nghĩa `BLOCK` (kể cả block lồng, block xref), `DIMENSION` kèm block ẩn danh `*Dn`, `ARC`, `ELLIPSE`, `SPLINE`,
  đa tuyến 3D... (không còn bị "rã" thành đường). Khối nào chứa đối tượng bạn đã chuyển thành đối tượng tự vẽ để sửa thì khối đó được rã, phần còn lại giữ nguyên.
  Chữ font VNI được đổi sang Unicode khi lưu. Chưa lưu: giá trị thuộc tính `ATTRIB` của block, kiểu dimension riêng (dimension dùng style Standard nhưng hình vẫn đúng nhờ block), HATCH tô (chỉ lưu đường biên).
- **Mở file = bản vẽ mới (`js/26-document.js`)**: mở DXF/DWG sẽ thay thế toàn bộ nội dung đang có (hỏi xác nhận nếu đã có đối tượng tự vẽ/Corridor/Surface/mạng lưới). Trước đây bản cũ còn nằm lại và lệch cạnh bản mới
  (do gốc toạ độ cảnh đổi), gây hiện tượng "thêm một tuyến đường kế bên bị rã thành polyline". Corridor lưu ra DXF là khối 3DFACE (hình học, không phải Corridor chỉnh sửa được).
- **Mô hình 3D mạng lưới (`js/28-model3d.js`)**: nút **Mô hình 3D** (tab Cấp thoát nước): cống/ống (hình trụ nghiêng theo độ dốc), hố ga (đáy ga → đỉnh ga, kích thước thật, hố lắng cặn), van/tê/co/trụ cứu hoả/đồng hồ, mối nối tại điểm gãy.
  Cao độ bám theo Surface và các tuyến đường; ống nằm dưới mặt đất hiển thị xuyên qua Surface. Ô "Thành ống" (bảng quản lý) đặt chiều dày thành ống.
- **Xuất IFC4 (`js/29-ifc-export.js`)**: nút **Xuất IFC** (Home → Files hoặc tab Cấp thoát nước): `IfcPipeSegment`, `IfcDistributionChamberElement` (MANHOLE), `IfcValve`, `IfcPipeFitting`, `IfcFireSuppressionTerminal`, `IfcFlowMeter`, mỗi tuyến là `IfcDistributionSystem`;
  đường (Corridor, nút giao) là `IfcCivilElement` dạng lưới tam giác theo màu vật liệu với **cao độ thật**; địa hình `IfcGeographicElement` (TERRAIN); mặt thiết kế `IfcCivilElement`. Có thuộc tính (Pset `CAD_Civil`: DN, vật liệu, độ dốc, cao độ đáy/đỉnh,
  hố lắng cặn…), vật liệu, màu và `IfcMapConversion` (toạ độ bản vẽ gốc). Đã kiểm tra bằng `ifcopenshell` (0 lỗi lược đồ IFC4, dựng được hình học mọi phần tử).
- **Kiểm thử**: `tools/setup_test_env.sh` dựng môi trường, `tools/tests/` chứa bộ kiểm thử Playwright (`make_fixtures.py`, `test_regress.js`, `test_save.js`, `test_bim.js`).

## San nền theo lưới ô vuông (`js/30-grading.js`, `js/31-grading-ui.js`)

- **Tab "San nền"**: *Vẽ biên khu* (click các đỉnh, Enter / chuột phải / double-click để đóng) hoặc *Từ polyline đang chọn* (polyline kín). Hộp thiết lập: tên khu, cạnh ô X × Y, góc xoay lưới,
  Surface tự nhiên, cao độ thiết kế (**phẳng**, **nghiêng** theo dốc X/Y %, hoặc **theo Surface thiết kế**), hệ số đầm nén K, bề dày bóc hữu cơ (tính trên toàn bộ hoặc diện tích đắp).
- **Tính toán**: cao độ tự nhiên và thiết kế tại các nút lưới; mỗi ô được **cắt theo biên dự án**; khối lượng = ∫(thiết kế − tự nhiên) trên phần ô nằm trong biên, nội suy song tuyến giữa 4 nút
  (ô cùng dấu: V = F × h_tb chính xác; ô lẫn đào – đắp: tích phân số, tách riêng đào và đắp). Đã kiểm tra khớp với tích phân số độc lập (đa giác lõm, lưới xoay 20°, ô lẫn đào-đắp: sai lệch < 0,1%).
  Nút nằm ngoài Surface được nội suy từ nút lân cận (có cảnh báo); mọi nút có thể sửa tay cao độ tự nhiên / thiết kế trong bảng quản lý.
- **Mặt bằng**: lưới (đã cắt theo biên), biên dự án (nét đứt xanh), mỗi ô có vòng tròn ghi *diện tích / chênh cao / khối lượng*, tên ô ở trên (chữ cái hàng từ Nam lên Bắc + số cột từ Tây sang Đông, VD "E8"),
  cao độ thiết kế (đỏ) và tự nhiên (tím) tại các nút. Ghi vào DXF trên layer `SAN_NEN`, `SAN_NEN_CHU`.
- **Bảng quản lý**: tham số, tổng hợp, theo cột, theo ô (click một hàng để phóng tới ô), nút lưới.
- **Bảng khối lượng lên bản vẽ** (nút *Bảng khối lượng*): "Khối lượng san nền Khu X" (theo ô, cột Đào/Đắp), "Bảng khối lượng tổng hợp" (theo cột), "Khối lượng bóc hữu cơ" — là đối tượng CAD thật
  (lưới vàng, tiêu đề đỏ, chữ trắng) theo tỉ lệ bản vẽ hiện tại, layer `SAN_NEN_BANG*`; Undo một lần. Cũng xuất **CSV** (mở bằng Excel, có BOM UTF-8).
- **Mặt cắt san nền**: click các điểm của đường mặt cắt; bảng gồm cao độ tự nhiên, cao độ thiết kế, dốc dọc thiết kế (%), cự li lẻ, cự li cộng dồn, tên cọc (MC1.1, MC1.2…, đổi được tiền tố và khoảng cách cọc),
  tỉ lệ X/Y đổi được; đưa lên bản vẽ (layer `SAN_NEN_MC*`) hoặc xuất SVG. Hai hàng "Đường thẳng, đường cong" và "Bình đồ sơ lược" hiện là đường chỉ báo.
- **Vòng tròn đào / đắp**: vòng **vàng** = ô đắp, vòng **đỏ** = ô đào (theo dấu khối lượng ròng của ô; ô lẫn đào-đắp lấy theo phần chiếm ưu thế). Màu được ghi cả vào DXF.
- **Nhãn ô không chồng nhau**: ô lớn đặt vòng tại trọng tâm; ô nhỏ ven biên mà vòng sẽ đè lên vòng khác (thường ở biên xiên) được đưa **ra ngoài biên**, sát biên và trượt dọc biên khi cần, kèm một chấm tại trọng tâm ô và đường dẫn nối tới vòng.
  Tắt/bật bằng ô "Tránh chồng" trong bảng quản lý (tắt = mọi vòng ở trọng tâm). Kiểm thử: `tools/tests/test_grading_labels.js` (hình bình hành xiên, đa giác lõm, tam giác: 0 cặp vòng chồng nhau).
- **Khối san nền 3D** (`js/32-grading-3d.js`): nút *Khối san nền 3D* (tab San nền) hoặc ô "Khối 3D" trong bảng quản lý. Mỗi ô cho khối **đắp** (xanh lá: mặt trên = cao độ thiết kế, mặt dưới = mặt đất tự nhiên) và khối **đào** (đỏ: mặt trên = mặt đất tự nhiên, mặt dưới = thiết kế),
  nội suy song tuyến giữa 4 nút nên thể tích lưới khớp khối lượng tính (< 0,5%). Ô lẫn đào-đắp được tách theo dấu chênh cao; mỗi khối là lưới kín chuẩn.
- **Xuất IFC kèm thông tin**: hộp thoại *Xuất IFC* có mục "Khối san nền". Mỗi khối là `IfcCivilElement` (ObjectType `Earthworks Fill` / `Earthworks Cut`, vật liệu "Đất đắp" / "Đất đào", màu xanh lá / đỏ) với Pset `CAD_Civil`
  (khu, tên ô, hàng, cột, loại, diện tích, chênh cao trung bình, khối lượng, khối lượng × K, ô đủ/cắt biên, ô lẫn đào-đắp, cạnh ô, chênh cao 4 nút) và `BaseQuantities` (Area, Volume, AverageHeight).
  Mỗi khu là một `IfcGroup` có Pset tổng hợp (số ô, tổng diện tích, diện tích/khối lượng đào, đắp, K, khối lượng đắp × K, bóc hữu cơ, chế độ cao độ thiết kế). Đã kiểm tra bằng `ifcopenshell` (0 lỗi lược đồ; tổng Qto khớp tính toán, thể tích hình học khớp Qto).
- Kiểm thử: `tools/tests/test_grading3d.js`.

- Kiểm thử: `tools/tests/test_grading_numerics.js` (so với tích phân số) và `tools/tests/test_grading.js` (vẽ biên → bảng → CSV → mặt cắt → DXF).

## Đấu nối giữa các tuyến và bảng tổng hợp hố ga - cống (`js/21`, `js/22`, `js/33-pipe-summary.js`)

- **Đấu nối tuyến**: cuối tuyến có thể **đấu nối vào** hố ga của tuyến khác (tuyến nhánh đổ vào tuyến chính), hoặc đầu tuyến **xuất phát từ** hố ga của tuyến khác. Có 2 cách:
  vẽ tuyến mới rồi **click gần hố ga** (hoặc **click giữa một đoạn cống** — app tự chèn hố ga / tê vào tuyến kia khi bạn kết thúc tuyến), hoặc chọn trong bảng quản lý
  (ô "Đầu tuyến xuất phát từ" / "Cuối tuyến đấu nối vào"). Nút đấu nối là **hố ga dùng chung**: cùng vị trí, cùng tên, chỉ vẽ một lần ở mặt bằng và 3D/IFC (đánh dấu ⇄ trong bảng).
- **Tính toán**: đáy hố ga = đáy cống thấp nhất trong **tất cả** cống đi vào/đi ra hố ga đó (kể cả cống của tuyến nhánh) − hố lắng cặn; tuyến nhánh đi ra từ hố ga lấy đáy cống đầu = đáy cống thấp nhất tại hố ga đó
  (có thể đặt tay "đáy đầu tuyến"). Tuyến nước: điểm rẽ nhánh tự thành phụ kiện tê. Xoá tuyến / bỏ đấu nối thì nút trở lại hố ga riêng. Đấu nối được lưu trong file JSON.
- **Loại hố ga / Loại cống**: nhập theo từng hố ga / từng đoạn (mặc định theo tuyến), dùng cho bảng tổng hợp.
- **Chiều dày thành hố ga** (`mhT`, mặc định 0.15 m cho tuyến mới; tuyến cũ giữ 0): kích thước **Rộng × Dài** là **LÒNG** hố ga, kích thước **ngoài = lòng + 2 × thành** (đặt chung cho tuyến, ghi đè từng hố ga ở cột "Thành").
  **Chiều dài cống** trong bảng tổng hợp = KC lẻ − (kích thước **lòng** hố ga trước + sau) / 2 (VD lòng 0.7: KC 20.00 ra 19.30); chiều dày thành **không** trừ vào chiều dài cống mà chỉ để thể hiện:
  mặt bằng vẽ cả đường ngoài và đường lòng; trắc dọc vẽ hố ga theo bề rộng ngoài; 3D: thân hố ga rỗng + bản đáy dày bằng thành; IFC: `IfcRectangleHollowProfileDef` / `IfcCircleHollowProfileDef` đùn từ mặt bản đáy lên đỉnh ga + bản đáy,
  Pset có chiều dày thành, kích thước lòng và ngoài. Kiểm thử: `tools/tests/test_manhole_wall.js`.
- **Bảng tổng hợp** (nút *Bảng tổng hợp*): "THÔNG SỐ GIẾNG THU" (tên, loại, CĐ đỉnh, CĐ đáy (đỏ), KC lẻ) và "THÔNG SỐ CỐNG" (chiều dài cống thông thủy = KC lẻ − kích thước hố ga, đường kính, loại cống,
  độ dốc âm theo chiều chảy, CĐ đáy cống), gom theo "TUYẾN SỐ n (TỪ … ĐẾN … ĐẤU NỐI VÀO …)"; hàng hố ga đấu nối chữ đỏ. Chọn gọi là "giếng thu" hoặc "hố ga", độ dốc dạng m/m hoặc %.
  **Đặt lên bản vẽ** (đối tượng CAD, layer `THOAT_NUOC_BANG*`) hoặc **xuất CSV**. Kiểm thử: `tools/tests/test_pipe_ties.js` (số liệu theo bảng mẫu).

## Thống kê khối lượng vật tư cấp nước (`js/34-water-boq.js`)

- Nút **Thống kê vật tư** (tab Cấp thoát nước, hoặc trong bảng quản lý tuyến). Ba bảng:
  **Đường ống** — gom theo vật liệu và DN: số đoạn, chiều dài mặt bằng, chiều dài thực (kể chênh cao đáy ống); **Phụ kiện** — gom theo loại, kích thước (DN hoặc DN×DN2) và vật liệu: số lượng và vị trí
  (van, tê, côn thu, bịt, trụ cứu hoả, đồng hồ, van xả cặn/khí; **tê tại chỗ rẽ nhánh** tự có, kích thước nhánh theo ống nhánh; **co (cút) tại điểm gãy** quy về cấp góc gần nhất 11.25°/22.5°/30°/45°/60°/90°);
  **Khối lượng đào – đắp rãnh ống** (tuỳ chọn, tham khảo) — theo từng DN: đào đất, cát đệm, ống chiếm chỗ, đắp lại; tham số: bề rộng thêm mỗi bên, bề dày cát đệm, mái dốc rãnh.
- Gom **toàn mạng** hoặc **từng tuyến + tổng**. Vật liệu phụ kiện mặc định: van/tê/co/trụ cứu hoả/van xả = Gang, đồng hồ = Đồng, bịt và côn thu = vật liệu ống; sửa ở cột **Vật liệu PK**; cột **DN2** cho tê/côn thu trong bảng quản lý.
- Đặt lên bản vẽ (đối tượng CAD, layer `CAP_NUOC_BANG*`) hoặc xuất **CSV** (Excel). Kiểm thử: `tools/tests/test_water_boq.js`.

## Mô hình 3D chi tiết phụ kiện cấp nước (`js/35-fitting-models.js`, `js/28-model3d.js`, `js/29-ifc-export.js`)

- Phụ kiện dựng theo **kích thước ngoài đời thật tính từ DN**: mặt bích (đường kính ngoài ≈ 1.1·DN + 110 mm, dày ≈ 14 mm + 0.1·DN) kèm bu lông 4/8/12 con; **phụ kiện gang có bích, sơn xanh**; phụ kiện nhựa (HDPE, PVC) nối bằng măng sông.
- **Co (cút)**: đoạn cong bán kính 1.2·D theo đúng góc gãy (90°, 45°, 22.5°…), bích hai đầu; gãy dưới 5° dùng măng sông. **Tê**: thân + nhánh theo đúng hướng ống nhánh, kích thước nhánh theo ống nhánh.
  **Van cổng**: thân, nắp, bích nắp, cổ cần; đặt chôn thì có cần nối dài, ống bảo vệ, đầu vuông, vành và nắp hố van ngang mặt đất; đặt nông thì tay quay đỏ. **Đồng hồ nước**: thân và cổ, mặt số, kính, kim, ô số.
  **Trụ cứu hoả nổi**: tê, ống đứng, bích chân, thân đỏ, họng Ø65 ×2 và Ø100 có nắp, nắp vòm, đầu vặn, bệ bê tông (cao ~0.75 m trên mặt đất). **Côn thu**, **bịt** (bích mù), **van xả cặn** (tê + van đứng + hố van), **van xả khí** (tê + van bi + van xả khí + hố van).
- **Ống được cắt bớt đúng chỗ phụ kiện** (ống nhánh cắt bằng độ dài nhánh của tê); BOQ vẫn tính theo khoảng cách tâm. Mô hình tô bóng sẵn nên nhìn có khối mà không cần đèn.
- Nút **Nhìn xuyên** (tab Cấp thoát nước): vẽ mạng lưới ở lượt thứ hai sau khi xoá độ sâu → thấy ống chôn dưới Surface mà các bộ phận vẫn che nhau đúng; tắt để Surface che ống chôn.
- **IFC**: phụ kiện xuất dạng lưới tam giác nhiều màu (`IfcValve`, `IfcFlowMeter`, `IfcFireSuppressionTerminal`, `IfcPipeFitting`) đặt đúng vị trí và hướng, kèm thuộc tính (loại, DN, DN2, vật liệu, góc gãy); ống xuất đã cắt bớt, Pset có cả chiều dài tính (tâm–tâm) và chiều dài hình học.
  Kiểm thử: `tools/tests/test_fittings.js`.

## Giấy phép

Thư viện `acadrust` (https://github.com/hakanaktt/acadrust) dùng giấy phép **MPL-2.0**. File `.wasm` có chứa thư viện này;
mã nguồn thư viện công khai ở địa chỉ trên. Mã `dwg-bridge/` là của dự án này.
