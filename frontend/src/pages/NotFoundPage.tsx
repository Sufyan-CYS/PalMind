import { Link } from 'react-router-dom';
import { Logo } from '../components/ui/Logo';
import { useI18n } from '../i18n/I18nContext';

export default function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <Logo size={80} withText={false} />
      <h1 className="text-5xl font-black text-orange">404</h1>
      <p className="text-cream/70">{t('notFound')}</p>
      <Link to="/" className="btn btn-teal">{t('back2')}</Link>
    </div>
  );
}
