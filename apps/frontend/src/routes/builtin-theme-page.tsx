import { BackLink, PageHead } from '@/components/page-head';
import { MoreMenu } from '@/components/more-menu';
import { useThemeActions } from './use-theme-actions';
import type { BuiltinTheme } from '@quiz-dock/contracts';
import { CopyPlus, Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { builtinValues, isAccessible } from '@/lib/themes';
import { apiErrorText } from '../api/http';
import { useRole } from '../auth/use-role';
import { ThemePreviewPanel } from '../game/theme-preview';
import { AccessibleBadge } from './themes-page';

/**
 * A theme shipped with QuizDock, read-only, as a template is: seen at work, and the way
 * to a theme of one's own from it.
 */
export function BuiltinThemePage({ themeKey }: { themeKey: BuiltinTheme }) {
  const { t } = useTranslation('themes');
  const { isHost } = useRole();
  const [error, setError] = useState<string | null>(null);
  const actions = useThemeActions((err) => setError(apiErrorText(err)));
  const values = builtinValues(themeKey);
  const name = t(`builtin.${themeKey}`);

  return (
    <section className="flex flex-col gap-6">
      <PageHead
        back={<BackLink to="/themes" label={t('title')} />}
        title={name}
        state={isAccessible(values) ? <AccessibleBadge /> : null}
        main={
          isHost ? (
            <Button
              type="button"
              size="sm"
              onClick={() => actions.customize(themeKey)}
              disabled={actions.customizing}
            >
              <CopyPlus className="size-4" />
              {t('customize')}
            </Button>
          ) : null
        }
        menu={<MoreMenu label={t('more', { name })} entries={[actions.makeDefault(themeKey)]} />}
        facts={
          <p className="flex flex-wrap items-center gap-x-3">
            <span>{t('shippedMeta')}</span>
            {actions.isDefault(themeKey) ? (
              <span className="text-foreground inline-flex items-center gap-1 font-medium">
                <Star className="size-3.5" />
                {t('isDefault')}
              </span>
            ) : null}
          </p>
        }
      >
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </PageHead>
      <ThemePreviewPanel theme={values} />
    </section>
  );
}
