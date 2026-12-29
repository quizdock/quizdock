import { OFFICIAL_STORE_URL } from '@quiz-dock/contracts';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox-field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useReadOperation } from './admin-api';
import { readOnlyReason } from './settings-model';
import { useOperationAction } from './use-operation-action';

const KEY = 'QUIZ_STORE_URL';
/** As the setting bounds it. */
const MAX_STORES = 5;

const isStoreUrl = (text: string) => {
  try {
    return /^https?:$/.test(new URL(text).protocol);
  } catch {
    return false;
  }
};

/**
 * The community store in one switch (`QUIZ_STORE_URL`): on, it reads the
 * official store; other stores are added by their address. Read-only, it says
 * why, as every setting does.
 */
export function CommunityStoreCard() {
  const { t } = useTranslation('admin');
  const list = useReadOperation('settings.list');
  const action = useOperationAction();
  const [other, setOther] = useState('');
  const data = list.data?.data;
  const row = data?.rows.find((r) => r.key === KEY);
  if (!data || !row) return null;

  const stores = Array.isArray(row.value) ? (row.value as string[]) : [];
  const on = stores.length > 0;
  const official = stores.includes(OFFICIAL_STORE_URL);
  const others = stores.filter((s) => s !== OFFICIAL_STORE_URL);
  const reason = readOnlyReason(row, data.access);
  const tokenMissing = data.access.tokenRequired && !data.access.tokenSet;
  const writable = !reason && !tokenMissing;
  const disabled = !writable || action.busy;

  const save = (next: string[]) =>
    action.act(
      'settings.set',
      { key: KEY, value: next.join(',') },
      {
        title: t('store.confirmTitle'),
        description: next.length
          ? t('store.confirmOn', { count: next.length })
          : t('store.confirmOff'),
      },
    );
  const add = (e: FormEvent) => {
    e.preventDefault();
    const url = other.trim();
    if (!isStoreUrl(url) || stores.includes(url) || stores.length >= MAX_STORES) return;
    void save([...stores, url]).then((done) => {
      if (done) setOther('');
    });
  };

  return (
    <section
      aria-labelledby="community-store-title"
      className="bg-card flex flex-col gap-3 rounded-xl border p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="community-store-title" className="font-semibold">
            {t('store.title')}
          </h2>
          <p className="text-muted-foreground text-sm">{t('store.intro')}</p>
        </div>
        <Switch
          checked={on}
          disabled={disabled}
          aria-labelledby="community-store-title"
          onCheckedChange={(next) => void save(next ? [OFFICIAL_STORE_URL] : [])}
        />
      </div>
      {on ? (
        <>
          <CheckboxField
            checked={official}
            disabled={disabled}
            onChange={(next) => void save(next ? [OFFICIAL_STORE_URL, ...others] : others)}
            label={t('store.official')}
            hint={<span className="break-all">{OFFICIAL_STORE_URL}</span>}
          />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              {t('store.others')}{' '}
              <span className="text-muted-foreground font-normal">
                {t('store.othersMax', { count: MAX_STORES - 1 })}
              </span>
            </span>
            {others.length ? (
              <ul className="flex flex-col gap-1">
                {others.map((url) => (
                  <li key={url} className="flex items-center gap-2 text-sm">
                    <code className="min-w-0 flex-1 break-all">{url}</code>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={disabled}
                      aria-label={t('store.remove', { url })}
                      onClick={() => void save(stores.filter((s) => s !== url))}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <form className="flex gap-2" onSubmit={add}>
              <label className="min-w-0 flex-1">
                <span className="sr-only">{t('store.otherLabel')}</span>
                <Input
                  value={other}
                  disabled={disabled || stores.length >= MAX_STORES}
                  placeholder="https://…/registry.json"
                  onChange={(e) => setOther(e.target.value)}
                />
              </label>
              <Button
                type="submit"
                variant="outline"
                disabled={
                  disabled ||
                  !isStoreUrl(other.trim()) ||
                  stores.includes(other.trim()) ||
                  stores.length >= MAX_STORES
                }
              >
                <Plus aria-hidden className="size-4" />
                {t('store.add')}
              </Button>
            </form>
          </div>
        </>
      ) : null}
      <p className="text-muted-foreground text-xs">
        {on ? `${t('store.noteOn')} ${t('store.noteLikes')}` : t('store.noteOff')}
      </p>
      {reason ? (
        <>
          <Badge variant="muted" className="w-fit gap-1">
            <Lock aria-hidden className="size-3" />
            {t(`readOnly.${reason}`)}
          </Badge>
          {reason === 'scope' ? (
            <p className="text-muted-foreground text-xs">{t('store.scopeHelp')}</p>
          ) : null}
        </>
      ) : tokenMissing ? (
        <Badge variant="muted" className="w-fit gap-1">
          <Lock aria-hidden className="size-3" />
          {t('refusals.local_mode_token')}
        </Badge>
      ) : null}
      {action.error ? (
        <p role="alert" className="text-destructive text-sm">
          {action.error}
        </p>
      ) : null}
      {action.confirmDialog}
    </section>
  );
}
