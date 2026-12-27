export function validateSignup({displayName,email,password,confirmation}) {
  if (!displayName?.trim() || displayName.trim().length > 20) return '닉네임은 1~20자로 입력해주세요.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() || '')) return '이메일 주소를 확인해주세요.';
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) return '비밀번호는 8~128자로 입력해주세요.';
  if (password !== confirmation) return '비밀번호가 서로 달라요. 다시 확인해주세요.';
  return null;
}

export function authError(error) {
  const messages = {
    'auth/invalid-credential':'이메일 또는 비밀번호를 확인해주세요.',
    'auth/user-not-found':'이메일 또는 비밀번호를 확인해주세요.',
    'auth/wrong-password':'이메일 또는 비밀번호를 확인해주세요.',
    'auth/invalid-email':'이메일 주소를 확인해주세요.',
    'auth/email-already-in-use':'이미 가입한 이메일이에요. 로그인하거나 비밀번호를 재설정해주세요.',
    'auth/weak-password':'비밀번호를 8자 이상으로 입력해주세요.',
    'auth/too-many-requests':'시도가 너무 많아요. 잠시 후 다시 시도해주세요.',
    'auth/network-request-failed':'네트워크 연결을 확인한 후 다시 시도해주세요.',
    'auth/popup-blocked':'로그인 팝업이 차단됐어요. 팝업을 허용한 뒤 다시 시도해주세요.',
    'auth/popup-closed-by-user':'로그인 창이 닫혔어요. 다시 시도해주세요.',
    'auth/cancelled-popup-request':'이미 열린 로그인 창을 확인해주세요.',
    'auth/unauthorized-domain':'이 사이트의 로그인 연결 설정을 확인해야 해요. 운영자에게 알려주세요.',
    'auth/operation-not-allowed':'이 로그인 방식은 아직 준비 중이에요. 다른 방식을 이용해주세요.',
    'auth/account-exists-with-different-credential':'다른 로그인 방식으로 가입한 이메일이에요. 처음 가입한 방식으로 로그인해주세요.',
    'auth/user-disabled':'사용이 중지된 계정이에요. 운영자에게 문의해주세요.',
    'auth/requires-recent-login':'다시 로그인한 후 시도해주세요.'
  };
  return messages[error?.code] || null;
}

export function playerSaveError(error,admin){
  if(error?.code==='unauthenticated')return '멤버 정보를 저장하지 못했어요. 다시 로그인해주세요.';
  if(error?.code!=='permission-denied')return null;
  return admin
    ? '멤버 정보를 저장하지 못했어요. 라인·티어, 닉네임, 시그니쳐를 확인해주세요. 계속 실패하면 모임 권한과 Firebase 저장 규칙을 확인해주세요.'
    : '멤버 정보를 저장하지 못했어요. 내 계정에 연결된 프로필과 입력 내용을 확인해주세요. 다른 멤버의 정보는 운영자만 수정할 수 있어요.';
}

export const resetConfirmation='가입된 이메일이라면 비밀번호 재설정 메일이 발송돼요. 받은편지함과 스팸함을 확인해주세요.';
