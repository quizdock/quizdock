import {
  MUSIC_PRESETS,
  MUSIC_SETTING_NAME_MAX,
  type MusicPreset,
  type MusicSettingSummary,
  type RoomSoundsPayload,
  type RoomSoundsSettings,
} from '@quiz-dock/contracts';
import { Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';

/** What the host does with their saved music settings, from the console. */
export interface MusicSettingActions {
  save: (name: string, replace: boolean) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
}

const SAVED = 'saved:';

/** The name the server keeps: trimmed (SPECIFICATIONS-MEDIA §9.3). */
const clean = (name: string) => name.trim();

type Form =
  | { kind: 'save' }
  | { kind: 'choose' }
  | { kind: 'rename'; id: string }
  | { kind: 'delete'; id: string; name: string }
  | null;

/**
 * *When it plays*: the proposed presets, then the host's saved settings. Changed by hand,
 * the music is *Custom*, and saving it under a name is a deliberate act; a saved
 * setting picked can be renamed or deleted beside the selector.
 */
export function MusicSettingControls({
  sounds,
  settings,
  onChange,
  actions,
}: {
  sounds: RoomSoundsPayload;
  /** The host's saved settings; null while they are not known (no saving then). */
  settings: MusicSettingSummary[] | null;
  onChange: (patch: RoomSoundsSettings) => void;
  actions?: MusicSettingActions;
}) {
  const { t } = useTranslation('live');
  const nameId = useId();
  const modeId = useId();
  const [form, setForm] = useState<Form>(null);
  const [name, setName] = useState('');
  const setting = sounds.musicSetting;
  const picked = setting && !setting.modified ? setting : null;
  const custom = sounds.musicPreset === 'custom' && !picked;
  const value = picked ? `${SAVED}${picked.id}` : sounds.musicPreset;
  const canSave = !!actions && settings !== null;

  const taken = (n: string, except?: string) =>
    settings?.find((s) => s.name === clean(n) && s.id !== except) ?? null;
  const open = (next: Form, initial = '') => {
    setName(initial);
    setForm(next);
  };
  const close = () => setForm(null);

  const nameField = (
    <label className="flex flex-col gap-1" htmlFor={nameId}>
      <span className="text-xs font-medium">{t('control.sounds.musicSaved.nameLabel')}</span>
      <Input
        id={nameId}
        autoFocus
        className="h-8"
        maxLength={MUSIC_SETTING_NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <span id={modeId} className="text-xs font-medium">
          {t('control.sounds.musicMode')}
        </span>
        <span className="flex gap-1.5">
          <Select
            aria-labelledby={modeId}
            className="h-8 min-w-0 flex-1"
            value={value}
            onChange={(e) => {
              const v = e.target.value;
              close();
              if (v.startsWith(SAVED)) onChange({ music: { saved: v.slice(SAVED.length) } });
              else onChange({ music: { preset: v as Exclude<MusicPreset, 'custom'> } });
            }}
          >
            {custom ? (
              <option value="custom" disabled>
                {t('control.sounds.musicModes.custom')}
              </option>
            ) : null}
            <optgroup label={t('control.sounds.musicSaved.proposed')}>
              {MUSIC_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {t(`control.sounds.musicModes.${p}`)}
                </option>
              ))}
            </optgroup>
            {settings?.length ? (
              <optgroup label={t('control.sounds.musicSaved.mine')}>
                {settings.map((s) => (
                  <option key={s.id} value={`${SAVED}${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
          {picked && actions ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 shrink-0"
                aria-label={t('control.sounds.musicSaved.rename', { name: picked.name })}
                title={t('control.sounds.musicSaved.rename', { name: picked.name })}
                onClick={() => open({ kind: 'rename', id: picked.id }, picked.name)}
              >
                <Pencil className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="text-destructive size-8 shrink-0"
                aria-label={t('control.sounds.musicSaved.delete', { name: picked.name })}
                title={t('control.sounds.musicSaved.delete', { name: picked.name })}
                onClick={() => open({ kind: 'delete', id: picked.id, name: picked.name })}
              >
                <Trash2 className="size-4" />
              </Button>
            </>
          ) : null}
        </span>
      </div>

      {custom && canSave && form === null ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => (setting ? open({ kind: 'choose' }) : open({ kind: 'save' }))}
        >
          {t('control.sounds.musicSaved.save')}
        </Button>
      ) : null}

      {form?.kind === 'choose' && setting && actions ? (
        <div className="flex flex-col gap-1.5 rounded-md border p-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-start"
            onClick={() => {
              actions.save(setting.name, true);
              close();
            }}
          >
            {t('control.sounds.musicSaved.update', { name: setting.name })}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-start"
            onClick={() => open({ kind: 'save' })}
          >
            {t('control.sounds.musicSaved.saveAs')}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="self-end" onClick={close}>
            {t('control.sounds.musicSaved.cancel')}
          </Button>
        </div>
      ) : null}

      {form?.kind === 'save' && actions ? (
        <form
          className="border-primary/60 flex flex-col gap-2 rounded-md border p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean(name) || taken(name)) return;
            actions.save(clean(name), false);
            close();
          }}
        >
          {nameField}
          <p className="text-muted-foreground text-xs">{t('control.sounds.musicSaved.saveHint')}</p>
          {taken(name) ? (
            <Notice role="alert">
              <span>{t('control.sounds.musicSaved.taken', { name: clean(name) })}</span>
            </Notice>
          ) : null}
          <span className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              {t('control.sounds.musicSaved.cancel')}
            </Button>
            {taken(name) ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  actions.save(clean(name), true);
                  close();
                }}
              >
                {t('control.sounds.musicSaved.replace')}
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={!clean(name)}>
                {t('control.sounds.musicSaved.confirm')}
              </Button>
            )}
          </span>
        </form>
      ) : null}

      {form?.kind === 'rename' && actions ? (
        <form
          className="border-primary/60 flex flex-col gap-2 rounded-md border p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean(name) || taken(name, form.id)) return;
            actions.rename(form.id, clean(name));
            close();
          }}
        >
          {nameField}
          {taken(name, form.id) ? (
            <Notice role="alert">
              <span>{t('control.sounds.musicSaved.taken', { name: clean(name) })}</span>
            </Notice>
          ) : null}
          <span className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              {t('control.sounds.musicSaved.cancel')}
            </Button>
            <Button type="submit" size="sm" disabled={!clean(name) || !!taken(name, form.id)}>
              {t('control.sounds.musicSaved.confirm')}
            </Button>
          </span>
        </form>
      ) : null}

      {form?.kind === 'delete' && actions ? (
        <Notice role="alert">
          <span className="flex flex-col gap-1">
            <span>{t('control.sounds.musicSaved.deleteConfirm', { name: form.name })}</span>
            <span className="text-muted-foreground text-xs">
              {t('control.sounds.musicSaved.deleteHint')}
            </span>
            <span className="mt-1 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={close}>
                {t('control.sounds.musicSaved.cancel')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  actions.remove(form.id);
                  close();
                }}
              >
                {t('control.sounds.musicSaved.deleteOk')}
              </Button>
            </span>
          </span>
        </Notice>
      ) : null}
    </div>
  );
}
