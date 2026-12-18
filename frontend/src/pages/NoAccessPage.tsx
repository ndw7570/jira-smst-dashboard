import { useAuth } from "../auth/AuthProvider";
import { AuthLayout, Hint } from "../components/AuthLayout";
import { Button } from "../components/ui/Button";

export function NoAccessPage() {
  const { signOut } = useAuth();

  return (
    <AuthLayout title="볼 권한이 없습니다">
      <Hint>이 화면은 운영자 이상 등급만 볼 수 있습니다. 관리자에게 등급을 요청하세요.</Hint>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void signOut()}>
          로그아웃
        </Button>
        <Button onClick={() => void signOut()}>다른 계정으로 로그인</Button>
      </div>
    </AuthLayout>
  );
}
