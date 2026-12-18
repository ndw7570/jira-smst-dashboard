import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  accountsKey,
  canManage,
  changeTier,
  createAccount,
  grantableTiers,
  resetPassword,
  setActive,
  tierLabels,
  useAccounts,
  type Account,
  type Tier,
  type TempPassword,
} from "../api/accounts";
import { apiErrorLines } from "../auth/messages";
import { useMe } from "../auth/useMe";
import { AccountForm } from "../components/AccountForm";
import { ErrorBox } from "../components/ErrorBox";
import { ReasonDialog } from "../components/ReasonDialog";
import { TempPasswordDialog } from "../components/TempPasswordDialog";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "../components/ui/Table";
import { cx, focusRing } from "../lib/cx";

const selectClass = cx(
  "min-h-9 rounded-md border border-gray-300 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-950",
  focusRing,
);

interface RowProps {
  account: Account;
  actor: Tier;
  isSelf: boolean;
  busy: boolean;
  onReset: (account: Account) => void;
  onTier: (account: Account, tier: Tier) => void;
  onActive: (account: Account) => void;
}

function AccountRow({
  account,
  actor,
  isSelf,
  busy,
  onReset,
  onTier,
  onActive,
}: RowProps) {
  const manageable = !isSelf && canManage(actor, account.tier);
  const options = grantableTiers(actor).filter((tier) => tier !== account.tier);
  const [choice, setChoice] = useState<Tier | null>(null);
  const selected =
    choice !== null && options.includes(choice) ? choice : options[0];

  return (
    <TableRow data-account={account.username}>
      <TableCell>{account.username}</TableCell>
      <TableCell>{tierLabels[account.tier]}</TableCell>
      <TableCell>{account.is_active ? "사용 중" : "잠김"}</TableCell>
      <TableCell>
        <div className="flex items-center gap-1.5">
          {manageable ? (
            <>
              <Button
                disabled={busy}
                onClick={() => onReset(account)}
                aria-label={`${account.username} 비밀번호 재발급`}
              >
                비밀번호 재발급
              </Button>
              {selected ? (
                <>
                  <select
                    className={selectClass}
                    aria-label={`${account.username} 등급`}
                    value={selected}
                    onChange={(event) => setChoice(event.target.value as Tier)}
                  >
                    {options.map((tier) => (
                      <option key={tier} value={tier}>
                        {tierLabels[tier]}
                      </option>
                    ))}
                  </select>
                  <Button
                    disabled={busy}
                    onClick={() => onTier(account, selected)}
                    aria-label={`${account.username} 등급 변경`}
                  >
                    등급 변경
                  </Button>
                </>
              ) : null}
              {account.tier === "master" ? null : (
                <Button
                  disabled={busy}
                  onClick={() => onActive(account)}
                  aria-label={`${account.username} ${account.is_active ? "잠금" : "열기"}`}
                >
                  {account.is_active ? "잠금" : "열기"}
                </Button>
              )}
            </>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}

function AccountsAdmin({ actor, selfId }: { actor: Tier; selfId: number }) {
  const queryClient = useQueryClient();
  const accounts = useAccounts();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [shown, setShown] = useState<TempPassword | null>(null);
  const [lockTarget, setLockTarget] = useState<Account | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: accountsKey });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setErrors([]);
    try {
      await action();
      return true;
    } catch (caught) {
      setErrors(apiErrorLines(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const create = (loginId: string) =>
    run(async () => {
      setShown(await createAccount(loginId));
      await refresh();
    });

  const reissue = (account: Account) =>
    void run(async () => {
      setShown(await resetPassword(account.id));
    });

  const retier = (account: Account, tier: Tier) =>
    void run(async () => {
      await changeTier(account.id, tier);
      await refresh();
    });

  async function toggleActive(account: Account, reason: string) {
    await setActive(account.id, !account.is_active, reason);
    setLockTarget(null);
    await refresh();
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold">계정 관리</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          회원가입과 메일 재설정은 없습니다. 계정은 여기서 만들고, 비밀번호는
          재발급해 전달합니다.
        </p>
      </div>
      <AccountForm busy={busy} onCreate={create} />
      {errors.length > 0 ? (
        <div
          role="alert"
          className="rounded-md border border-idle/40 bg-red-50 px-3 py-2.5 text-sm dark:bg-red-400/10"
        >
          {errors.join(" ")}
        </div>
      ) : null}
      {accounts.isError ? (
        <ErrorBox reason={apiErrorLines(accounts.error).join(" ")} />
      ) : accounts.isPending ? (
        <p role="status">불러오는 중</p>
      ) : (
        <Card className="p-0">
          <TableRoot>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell scope="col">아이디</TableHeaderCell>
                  <TableHeaderCell scope="col">등급</TableHeaderCell>
                  <TableHeaderCell scope="col">상태</TableHeaderCell>
                  <TableHeaderCell scope="col">관리</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
              {accounts.data.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  actor={actor}
                  isSelf={account.id === selfId}
                  busy={busy}
                  onReset={reissue}
                  onTier={retier}
                  onActive={setLockTarget}
                />
              ))}
              </TableBody>
            </Table>
          </TableRoot>
        </Card>
      )}
      {shown ? (
        <TempPasswordDialog
          username={shown.username}
          password={shown.temp_password}
          days={shown.temp_password_days}
          onClose={() => setShown(null)}
        />
      ) : null}
      {lockTarget ? (
        <ReasonDialog
          title={lockTarget.is_active ? "계정 잠금" : "계정 열기"}
          submitLabel={lockTarget.is_active ? "잠그기" : "열기"}
          onSubmit={(reason) => toggleActive(lockTarget, reason)}
          onCancel={() => setLockTarget(null)}
        />
      ) : null}
    </section>
  );
}

export function AccountsPage() {
  const me = useMe();
  if (me.data === undefined) return <p role="status">불러오는 중</p>;
  if (grantableTiers(me.data.tier).length === 0) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">권한 안내</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">계정 관리는 관리자 이상 등급만 쓸 수 있습니다</p>
      </section>
    );
  }
  return <AccountsAdmin actor={me.data.tier} selfId={me.data.id} />;
}
