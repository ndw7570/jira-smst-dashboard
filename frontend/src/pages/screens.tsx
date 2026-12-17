interface ScreenProps {
  title: string;
}

function Screen({ title }: ScreenProps) {
  return <h2>{title}</h2>;
}

export const AccountsScreen = () => <Screen title="계정 관리" />;
