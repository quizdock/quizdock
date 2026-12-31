import { BackLink, PageHead } from '@/components/page-head';
import { MoreMenu } from '@/components/more-menu';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LoadFailed, PageLoading } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import { MediaUrlContext, mediaUrl } from '@/lib/media-url';
import type { StorePreviewDto } from '../api/generated/model';
import { useMeControllerMe } from '../api/generated/me/me';
import {
  getStoreControllerListQueryKey,
  useStoreControllerPreview,
  useStoreControllerTake,
  useStoreControllerWithdraw,
} from '../api/generated/store/store';
import { apiErrorText } from '../api/http';
import { StoreTermsLine, tagWords } from '@/components/store-terms-line';
import { useRole } from '../auth/use-role';
import { getDemo } from '../config';
import { LanguageLabel } from '@/components/language-label';
import { templateRoute } from '../router';
import { QuizStepsPreview } from './quiz-steps-preview';
import { sourceOfLocal } from './store-catalogue';
import { useStoreInstall, useAfterInstall, useUpdateInstalled } from './store-install';

/**
 * A shared template, before taking a copy (#39): the quiz preview itself (UI
 * system §3), fed with what the copy would create — the server reads the
 * template through the import. Only the header is the template's own.
 */
export function TemplatePage() {
  const { t } = useTranslation(['store', 'common']);
  const { templateId } = templateRoute.useParams();
  const {
    data,
    isPending,
    error: loadError,
  } = useStoreControllerPreview(templateId, { query: { retry: false } });
  if (isPending) return <PageLoading />;
  const template = data?.data;
  if (!template)
    return <LoadFailed error={loadError} notFound={t('errors:store.entry_not_found')} />;
  // Its media live in the catalogue: the stand-in ids the server gave point there.
  const resolve = (id: string) => template.media[id] ?? mediaUrl(id);
  return (
    <MediaUrlContext.Provider value={resolve}>
      <QuizStepsPreview
        quiz={{
          title: template.title,
          description: template.description,
          questionCount: template.questionCount,
          ownerName: template.author.name,
          tags: template.tags,
          license: template.license,
          questions: template.questions,
          slides: template.slides,
        }}
        header={<TemplateHeader template={template} />}
      />
    </MediaUrlContext.Provider>
  );
}

function TemplateHeader({ template }: { template: StorePreviewDto }) {
  const { t, i18n } = useTranslation(['store', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const take = useStoreControllerTake();
  const afterInstall = useAfterInstall();
  const update = useUpdateInstalled();
  const [updating, setUpdating] = useState(false);
  const withdraw = useStoreControllerWithdraw();
  const { isHost, isManager } = useRole();
  const { data: me } = useMeControllerMe({ query: { staleTime: 60_000, retry: false } });
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Withdrawing is its author's, or an admin's (the server says the same); never in a demo.
  const canWithdraw =
    !getDemo() && (isManager || (!!me && me.data.subject === template.author.subject));

  const onInstall = async (another: boolean) => {
    setError(null);
    try {
      await take.mutateAsync({
        id: template.id,
        params: another ? { another: 'true' } : undefined,
      });
      await afterInstall();
    } catch (e) {
      setError(apiErrorText(e, t('takeFailed')));
    }
  };
  const onUpdate = async (quizId: string) => {
    setError(null);
    setUpdating(true);
    try {
      await update.run(quizId, () => onInstall(true));
      await afterInstall();
    } catch (e) {
      setError(apiErrorText(e, t('updateFailed')));
    } finally {
      setUpdating(false);
    }
  };
  const onWithdraw = async () => {
    setConfirming(false);
    setError(null);
    try {
      await withdraw.mutateAsync({ id: template.id });
      await queryClient.invalidateQueries({ queryKey: getStoreControllerListQueryKey() });
      await navigate({ to: '/templates' });
    } catch (e) {
      setError(apiErrorText(e, t('withdrawFailed')));
    }
  };

  const install = useStoreInstall({
    source: sourceOfLocal(template),
    held: { revision: template.revision },
    busy: take.isPending || updating,
    onInstall: (another) => void onInstall(another),
    onUpdate: ({ quizId }) => void onUpdate(quizId),
  });

  return (
    <PageHead
      back={<BackLink to="/templates" label={t('backToCatalogue')} />}
      title={template.title}
      icons={isHost ? install.icons : null}
      main={isHost ? install.main : null}
      menu={
        <MoreMenu
          label={t('more')}
          entries={[
            canWithdraw && {
              label: t('withdraw'),
              icon: Trash2,
              destructive: true,
              onClick: () => setConfirming(true),
            },
          ]}
        />
      }
      facts={
        <div className="flex flex-col gap-1">
          {template.description ? (
            <p className="text-foreground max-w-prose">{template.description}</p>
          ) : null}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StoreTermsLine quiz={template} className="text-foreground" />
            <span className="empty:hidden">
              <LanguageLabel language={template.language} />
            </span>
            <span>{t('questionCount', { count: template.questionCount })}</span>
            {template.slideCount > 0 ? (
              <span>{t('slideCount', { count: template.slideCount })}</span>
            ) : null}
            <span>
              {t('sharedBy', {
                name: template.author.name,
                date: new Date(template.sharedAt).toLocaleDateString(i18n.language),
              })}
            </span>
            {template.license ? <span>{t('licence', { name: template.license })}</span> : null}
            {template.tags.length > 0 ? <span>{tagWords(template.tags)}</span> : null}
          </p>
          {/* Creating a quiz is a host's action: the others read, and are told why. */}
          {isHost ? install.note : <p>{t('takeNeedsHost')}</p>}
        </div>
      }
    >
      {update.dialog}
      {template.invalid ? (
        <Notice tone="warning">
          {t('unreadable', {
            where:
              template.invalid.item === null
                ? t('unreadableManifest')
                : t('unreadableItem', { n: template.invalid.item }),
          })}
        </Notice>
      ) : null}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        destructive
        title={t('withdrawConfirm.title')}
        description={t('withdrawConfirm.description')}
        confirmLabel={t('withdraw')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void onWithdraw()}
      />
    </PageHead>
  );
}
