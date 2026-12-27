// Match the existing server payload contract in the entry form, before a
// guest spends the entire signed attempt using an un-submittable identity.
export const MAX_GUEST_LABEL_CHARS = 512;

export const validGuestLabel=(value:unknown)=>value===undefined||value===null||(typeof value==='string'&&value.length<=MAX_GUEST_LABEL_CHARS);

export function guestIdentityError(name:string,phone:string):string|null {
  if(!name.trim())return 'Vui lòng nhập họ và tên của bạn trước khi bắt đầu làm bài thi!';
  if(!validGuestLabel(name.trim()))return 'Họ tên không được vượt quá 512 ký tự. Hãy kiểm tra trước khi bắt đầu.';
  if(!validGuestLabel(phone.trim()))return 'Thông tin lớp / số điện thoại không được vượt quá 512 ký tự. Hãy kiểm tra trước khi bắt đầu.';
  return null;
}
