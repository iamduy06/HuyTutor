import React from 'react';

export const AdminMappingTab: React.FC = () => {
  return (
    <div className="bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-4">
      <div className="border-b border-gray-100 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-blue-600 text-white">
              ĐỐI SOÁT GOOGLE FORM
            </span>
            <h2 className="text-sm font-black text-gray-900 uppercase">
              [ĐỐI SOÁT GOOGLE FORM] - BẢNG 14 ENTRY IDS ĐƠN HÀNG
            </h2>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Kiểm tra khớp nối 14 trường dữ liệu đơn hàng và định dạng khi đồng bộ tự động sang Google Sheet (`1FAIpQLSdz1BLDnkEDLz0fWfhkLhB6SknNSVFUI6UDsLU2cEvIKTVN2Q`).
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-gray-200">
          <thead>
            <tr className="bg-[#e60049] text-white font-bold">
              <th className="border border-gray-200 p-2 text-left">STT</th>
              <th className="border border-gray-200 p-2 text-left">Entry ID</th>
              <th className="border border-gray-200 p-2 text-left">Tên trường trên Form</th>
              <th className="border border-gray-200 p-2 text-left">Quy tắc điền tự động</th>
            </tr>
          </thead>
          <tbody className="text-gray-700">
            <tr>
              <td className="border p-2">1</td>
              <td className="border p-2 font-mono font-bold">entry.528749633</td>
              <td className="border p-2 font-bold">Tên khách hàng</td>
              <td className="border p-2">Lấy từ `order.customer_name`</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">2</td>
              <td className="border p-2 font-mono font-bold">entry.598112260</td>
              <td className="border p-2 font-bold">Ngày bán</td>
              <td className="border p-2">Tự động chuẩn `YYYY-MM-DD` (Múi giờ VN)</td>
            </tr>
            <tr>
              <td className="border p-2">3</td>
              <td className="border p-2 font-mono font-bold">entry.1044261621</td>
              <td className="border p-2 font-bold">Giờ bán</td>
              <td className="border p-2">Tự động chuẩn `HH:mm` (Múi giờ VN)</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">4</td>
              <td className="border p-2 font-mono font-bold">entry.681163783</td>
              <td className="border p-2 font-bold">Địa chỉ</td>
              <td className="border p-2">
                Chỉ điền khi khách tích chọn `need_invoice = true`, ngược lại gửi trống `""`
              </td>
            </tr>
            <tr>
              <td className="border p-2">5</td>
              <td className="border p-2 font-mono font-bold">entry.575498379</td>
              <td className="border p-2 font-bold">MST / CCCD</td>
              <td className="border p-2">
                Chỉ điền khi khách tích chọn `need_invoice = true`, ngược lại gửi trống `""`
              </td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">6</td>
              <td className="border p-2 font-mono font-bold">entry.2088729906</td>
              <td className="border p-2 font-bold">Sản phẩm</td>
              <td className="border p-2">Lấy từ `product.google_form_product_name`</td>
            </tr>
            <tr>
              <td className="border p-2">7</td>
              <td className="border p-2 font-mono font-bold">entry.801296064</td>
              <td className="border p-2 font-bold">Số tiền</td>
              <td className="border p-2">Số tiền thực thu sau chiết khấu Combo</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">8</td>
              <td className="border p-2 font-mono font-bold">entry.906534887</td>
              <td className="border p-2 font-bold">Ghi chú</td>
              <td className="border p-2 font-bold text-[#e60049]">
                Word &rarr; Word dài | PDF &rarr; PDF dài | Flashcard &rarr; Flashcard | Trang
                tính &rarr; Trang tính | Thiết kế &rarr; Thiết kế
              </td>
            </tr>
            <tr>
              <td className="border p-2">9</td>
              <td className="border p-2 font-mono font-bold">entry.1610762805</td>
              <td className="border p-2 font-bold">Gmail</td>
              <td className="border p-2">Gmail khách hàng đã xác thực 2 lớp</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">10</td>
              <td className="border p-2 font-mono font-bold">entry.1680953650</td>
              <td className="border p-2 font-bold">Bạn là... (Nhóm khách hàng)</td>
              <td className="border p-2">
                Giáo viên công lập / Giáo viên ngoài công lập / Gia sư / Học sinh / Phụ huynh / Chủ trung tâm
              </td>
            </tr>
            <tr>
              <td className="border p-2">11</td>
              <td className="border p-2 font-mono font-bold">entry.112780521</td>
              <td className="border p-2 font-bold">Trừ điểm tích lũy</td>
              <td className="border p-2">Luôn gửi chuỗi rỗng `""`</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">12</td>
              <td className="border p-2 font-mono font-bold">entry.242891304</td>
              <td className="border p-2 font-bold">Số lượng</td>
              <td className="border p-2">
                Chỉ điền số lượng tài khoản khi định dạng là `Flashcard`, còn lại để trống `""`
              </td>
            </tr>
            <tr>
              <td className="border p-2">13</td>
              <td className="border p-2 font-mono font-bold">entry.317416358</td>
              <td className="border p-2 font-bold">Đơn vị khác</td>
              <td className="border p-2">Luôn gửi chuỗi rỗng `""`</td>
            </tr>
            <tr className="bg-gray-50">
              <td className="border p-2">14</td>
              <td className="border p-2 font-mono font-bold">entry.118891792</td>
              <td className="border p-2 font-bold">Người bán</td>
              <td className="border p-2 font-bold text-[#e60049]">Luôn mặc định là "Website"</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
