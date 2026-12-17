interface ScreenProps {
  title: string;
}

function Screen({ title }: ScreenProps) {
  return <h2>{title}</h2>;
}

export const OverviewScreen = () => <Screen title="개요" />;
export const PeopleScreen = () => <Screen title="사람별 현황" />;
export const ActivityScreen = () => <Screen title="활용 현황" />;
export const CriteriaScreen = () => <Screen title="판단 기준 · 데이터 출처" />;
export const AccountsScreen = () => <Screen title="계정 관리" />;
export const LoginScreen = () => <h1>로그인</h1>;
export const PasswordScreen = () => <h1>비밀번호 바꾸기</h1>;
