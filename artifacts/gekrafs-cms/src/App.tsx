import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk, useUser } from '@clerk/react';
import { setUploadAuthTokenGetter, useUpload } from '@workspace/object-storage-web';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { idID } from '@clerk/localizations';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Check, CircleAlert, Clock3,
  FileText, Image, Layers3, Menu, Plus, Send, Sparkles, UploadCloud, X,
  ShieldCheck, UserRound, UserPlus, RotateCcw, History, Mail, Ban,
} from 'lucide-react';
import {
  getGetAdminAuditEventsQueryKey, getGetAdminContentQueryKey, getGetAdminDashboardQueryKey, getGetAdminLeadershipQueryKey, getGetAdminUsersQueryKey, getGetPublicContentQueryKey, getGetPublicLeadershipQueryKey,
  useCreateAdminContent, useCreateAdminInvitation, useDeleteAdminContent, useGetAdminAuditEvents, useGetAdminContent, useGetAdminDashboard,
  useGetAdminUsers, useGetAdminContactSubmissions, useGetPublicContent, useHealthCheck, useRevokeAdminInvitation, useSubmitContact, useUpdateAdminContent, useUpdateAdminUser,
  useCreateLeadershipTerm, useUpdateLeadershipTerm, useCreateLeadershipMember, useUpdateLeadershipMember, useGetAdminLeadership, useGetPublicLeadership,
  setAuthTokenGetter,
} from '@workspace/api-client-react';
import type { AdminRole, AdminUser, ContentInput, ContentItem, ContentStatus, ContentType, LeadershipTerm, LeadershipMember, LeadershipStatus, LeadershipTermInput, LeadershipMemberInput } from '@workspace/api-client-react';
import { Link, Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { AdminGalleryPage } from '@/pages/gallery';

const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const maxImageBytes = 10 * 1024 * 1024;
const imageUrlForDisplay = (value: string | null | undefined) =>
  value ? (value.startsWith('/objects/') ? `/api/storage${value}` : value) : '';

if (!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY.');

const cmsLocalization = {
  ...idID,
  signIn: {
    ...(idID.signIn ?? {}),
    start: {
      ...(idID.signIn?.start ?? {}),
      title: 'Masuk ke CMS GEKRAFS Aceh',
      subtitle: 'Gunakan akun pengelola yang telah diundang.',
    },
  },
  signUp: {
    ...(idID.signUp ?? {}),
    start: {
      ...(idID.signUp?.start ?? {}),
      title: 'Aktivasi akun CMS',
      subtitle: 'Lengkapi akun pengelola GEKRAFS Aceh.',
    },
  },
  formFieldInputPlaceholder__emailAddress: 'nama@contoh.id',
  formFieldInputPlaceholder__emailAddress_username: 'nama@contoh.id',
  formFieldInputPlaceholder__password: 'Masukkan kata sandi',
};

const appearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#030c58',
    colorForeground: '#18323a',
    colorMutedForeground: '#63777d',
    colorDanger: '#b42318',
    colorBackground: '#ffffff',
    colorInput: '#ffffff',
    colorInputForeground: '#18323a',
    colorNeutral: '#18323a',
    fontFamily: 'Inter, sans-serif',
    borderRadius: '0.7rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-white rounded-2xl w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-slate-900 font-bold',
    headerSubtitle: 'text-slate-600',
    socialButtonsBlockButtonText: 'text-slate-800 font-medium',
    formFieldLabel: 'text-slate-800 font-medium',
    footerActionLink: 'text-cyan-800 font-semibold',
    footerActionText: 'text-slate-600',
    footerAction: 'hidden',
    dividerText: 'text-slate-500',
    identityPreviewEditButton: 'text-cyan-800',
    formFieldSuccessText: 'text-emerald-700',
    alertText: 'text-rose-800',
    logoBox: 'mb-3',
    logoImage: 'max-h-16',
    socialButtonsBlockButton: 'border-slate-200',
    formButtonPrimary: 'bg-cyan-800 hover:bg-cyan-900 text-white',
    formFieldInput: 'border-slate-300 text-slate-900',
    dividerLine: 'bg-slate-200',
    alert: 'bg-rose-50',
    otpCodeFieldInput: 'border-slate-300 text-slate-900',
    formFieldRow: 'text-slate-800',
    main: 'text-slate-900',
  },
};

const navItems = [
  { href: '/', label: 'Beranda' },
  { href: '/tentang', label: 'Tentang' },
  { href: '/struktur', label: 'Struktur' },
  { href: '/program', label: 'Program' },
  { href: '/aktivitas', label: 'Aktivitas' },
  { href: '/berita', label: 'Berita' },
  { href: '/galeri', label: 'Galeri' },
  { href: '/kontak', label: 'Kontak' },
];

const sampleEntries: ContentItem[] = [
  { id: -1, type: 'program', title: 'Ruang Tumbuh Kreatif', slug: 'ruang-tumbuh-kreatif', excerpt: 'Contoh program: ruang belajar dan berbagi bagi pelaku ekonomi kreatif Aceh.', body: 'Konten contoh ini disediakan sebagai demo tampilan. Silakan ganti dengan informasi program yang telah diverifikasi.', imageUrl: null, category: 'Pengembangan kapasitas', status: 'published', publishedAt: null, createdAt: '', updatedAt: '' },
  { id: -2, type: 'activity', title: 'Temu Kreatif Komunitas', slug: 'temu-kreatif-komunitas', excerpt: 'Contoh arsip aktivitas untuk mempertemukan gagasan dan jejaring kreatif.', body: 'Konten contoh ini disediakan sebagai demo tampilan. Silakan ganti dengan informasi aktivitas yang telah diverifikasi.', imageUrl: null, category: 'Kolaborasi', status: 'published', publishedAt: null, createdAt: '', updatedAt: '' },
  { id: -3, type: 'article', title: 'Membuka Ruang Kolaborasi Kreatif di Aceh', slug: 'ruang-kolaborasi-kreatif-aceh', excerpt: 'Contoh artikel editorial tentang peluang kolaborasi lintas subsektor kreatif.', body: 'Konten contoh ini disediakan sebagai demo tampilan. Silakan ganti dengan berita dan informasi yang telah diverifikasi.', imageUrl: null, category: 'Wawasan', status: 'published', publishedAt: null, createdAt: '', updatedAt: '' },
];

function usePublicItems(type?: ContentType) {
  const query = useGetPublicContent(type ? { type } : undefined);
  const data = Array.isArray(query.data) ? query.data : null;
  const fallback = sampleEntries.filter((item) => !type || item.type === type);
  return { ...query, items: data?.length ? data : (query.isSuccess || query.isError) ? fallback : [] };
}

function PageState({ loading, error, empty, children }: { loading?: boolean; error?: unknown; empty?: boolean; children?: ReactNode }) {
  if (loading) return <div className="notice" role="status"><span className="loader" /> Memuat informasi...</div>;
  if (error) return <div className="notice notice-error" role="alert"><CircleAlert size={19} /> Informasi belum dapat dimuat. Silakan coba kembali.</div>;
  if (empty) return <div className="notice">Belum ada konten untuk ditampilkan.</div>;
  return <>{children}</>;
}

function ImageUploadField({
  name,
  label,
  value,
  canUpload,
  canPreview = true,
  disabled,
  testId,
  onUploadingChange,
}: {
  name: string;
  label: string;
  value?: string | null;
  canUpload: boolean;
  canPreview?: boolean;
  disabled?: boolean;
  testId: string;
  onUploadingChange: (uploading: boolean) => void;
}) {
  const uploader = useUpload({ basePath: '/api/storage' });
  const [imagePath, setImagePath] = useState(value || '');
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    setImagePath(value || '');
    setLocalPreview(null);
    setPreviewFailed(false);
  }, [value]);

  useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!acceptedImageTypes.includes(file.type)) {
      setUploadError('Format tidak didukung. Pilih JPEG, PNG, WebP, atau GIF.');
      return;
    }
    if (file.size < 1 || file.size > maxImageBytes) {
      setUploadError('Ukuran gambar harus kurang dari atau sama dengan 10 MB.');
      return;
    }

    setUploadError('');
    setPreviewFailed(false);
    setLocalPreview(URL.createObjectURL(file));
    onUploadingChange(true);
    try {
      const result = await uploader.uploadFile(file);
      setImagePath(result.objectPath);
    } catch (uploadFailure) {
      setLocalPreview(null);
      setUploadError(
        uploadFailure instanceof Error && uploadFailure.message
          ? uploadFailure.message
          : 'Unggahan gagal. Silakan coba kembali.',
      );
    } finally {
      onUploadingChange(false);
    }
  };

  const clearImage = () => {
    setImagePath('');
    setLocalPreview(null);
    setPreviewFailed(false);
    setUploadError('');
  };
  const imageSource = localPreview || (
    imagePath.startsWith('/objects/') && !canPreview ? '' : imageUrlForDisplay(imagePath)
  );

  return <div className="image-upload-field">
    <input type="hidden" name={name} value={imagePath}/>
    <strong className="image-upload-label">{label}</strong>
    <div className="image-upload-preview">
      {imageSource && !previewFailed
        ? <img src={imageSource} alt={`Pratinjau ${label.toLowerCase()}`} onError={() => setPreviewFailed(true)} data-testid={`${testId}-preview`}/>
        : <div className="image-upload-empty"><Image size={19}/><span>{imagePath ? 'Gambar tersimpan; pratinjau publik tersedia setelah diterbitkan.' : 'Belum ada gambar yang dipilih.'}</span></div>}
    </div>
    <div className="image-upload-controls">
      {canUpload
        ? <label className="image-upload-picker" data-testid={`${testId}-picker`}>
            <UploadCloud size={16}/>{imagePath ? 'Ganti gambar' : 'Unggah gambar'}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={disabled || uploader.isUploading} aria-label={`${imagePath ? 'Ganti' : 'Unggah'} ${label.toLowerCase()}`}/>
          </label>
        : <span className="image-upload-restricted">Unggah gambar hanya tersedia untuk Editor dan Super Admin.</span>}
      {canUpload && imagePath && <button type="button" className="text-button image-remove" onClick={clearImage} disabled={disabled || uploader.isUploading}>Hapus gambar</button>}
      <small>JPG, PNG, WebP, atau GIF. Maksimal 10 MB.</small>
      {uploader.isUploading && <span className="image-upload-progress" role="status">Mengunggah gambar… {uploader.progress}%</span>}
      {uploadError && <span className="image-upload-error" role="alert">{uploadError}</span>}
    </div>
  </div>;
}

function leadershipStatusLabel(status: LeadershipStatus) {
  return ({ draft: 'Konsep', published: 'Terbit', archived: 'Diarsipkan' })[status];
}

function isLeadershipPhotoPublic(member: LeadershipMember | null | undefined, term: LeadershipTerm | undefined) {
  return Boolean(
    member &&
    term &&
    ['published', 'archived'].includes(term.status) &&
    (member.status === 'published' || (member.status === 'archived' && term.status === 'archived')),
  );
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 20);
  const [location] = useLocation();
  useEffect(() => {
    const updateScrollState = () => {
      const next = window.scrollY > 20;
      setIsScrolled((current) => current === next ? current : next);
    };
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);
  const isHome = location === '/';
  return (
    <header className={`site-header${isScrolled ? ' is-scrolled' : ''}${isHome ? ' is-home' : ''}`}>
      <div className="wrap nav-wrap">
        <Link href="/" className="brand" aria-label="GEKRAFS Aceh, beranda" data-testid="link-brand">
          <img src={`${basePath}/logo-gekrafs.png`} alt="Logo GEKRAFS Aceh" />
          <span><strong>GEKRAFS</strong><small>ACEH</small></span>
        </Link>
        <button className="mobile-menu" type="button" aria-label={menuOpen ? 'Tutup navigasi' : 'Buka navigasi'} aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)} data-testid="button-mobile-menu">{menuOpen ? <X /> : <Menu />}</button>
        <nav id="primary-navigation" className={`main-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Navigasi utama">
          {navItems.map((item) => <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className={location === item.href ? 'active' : ''} data-testid={`link-nav-${item.href.replace('/', '') || 'beranda'}`}>{item.label}</Link>)}
        </nav>
        <Link href="/kontak" className="nav-cta">Mari berkolaborasi <ArrowUpRight size={15} /></Link>
      </div>
    </header>
  );
}

function Footer() {
  return <footer className="site-footer"><div className="wrap footer-grid">
    <div className="footer-brand"><img src={`${basePath}/gekrafs-aceh.png`} alt="" /><div><strong>GEKRAFS Aceh</strong><p>Jln T. Daud Jl. Moh. Daud Beureuh No.62, Beurawe, Kec. Kuta Alam, Kota Banda Aceh, Aceh 23124.</p></div></div>
    <div><span className="footer-label">Jelajahi</span><Link href="/tentang">Tentang kami</Link><Link href="/program">Program</Link><Link href="/berita">Berita</Link></div>
    <div><span className="footer-label">Terhubung</span><Link href="/kontak">Kontak & kolaborasi</Link></div>
    <div className="footer-bottom">© {new Date().getFullYear()} GEKRAFS Aceh <span>Platform informasi komunitas ekonomi kreatif</span></div>
  </div></footer>;
}

function Layout({ children }: { children: ReactNode }) {
  return <><a className="skip-link" href="#main-content">Lewati ke konten utama</a><Header/><main id="main-content">{children}</main><Footer/></>;
}

function SectionIntro({ eyebrow, title, summary }: { eyebrow: string; title: string; summary: string }) {
  useEffect(() => {
    const pageTitle = `${title} | GEKRAFS Aceh`;
    document.title = pageTitle;
    document.querySelector('meta[name="description"]')?.setAttribute('content', summary.slice(0, 160));
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', pageTitle);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', summary.slice(0, 160));
  }, [summary, title]);
  return <div className="section-intro"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{summary}</p></div>;
}

function ItemCard({ item, detailPath }: { item: ContentItem; detailPath: string }) {
  return <Link href={`${detailPath}/${item.slug}`} className="content-card" data-testid={`card-content-${item.id}`}>
    <div className="card-image">{item.imageUrl ? <img src={item.imageUrl} alt="" /> : <div className="image-placeholder"><span>{item.type === 'program' ? 'PROGRAM' : item.type === 'activity' ? 'AKTIVITAS' : 'CERITA'}</span><Sparkles size={27}/></div>}</div>
    <div className="card-content"><span className="card-category">{item.category || typeLabel(item.type)}</span><h3>{item.title}</h3><p>{item.excerpt || item.body || 'Informasi selengkapnya segera hadir.'}</p><span className="text-link">Selengkapnya <ArrowRight size={15}/></span></div>
  </Link>;
}

function typeLabel(type: ContentType) {
  const labels: Record<ContentType, string> = { article: 'Berita', activity: 'Aktivitas', program: 'Program', page: 'Halaman', person: 'Profil', partner: 'Mitra', album: 'Galeri' };
  return labels[type];
}

function contentPath(type: ContentType) {
  return ({ article: '/berita', activity: '/aktivitas', program: '/program', page: '/halaman', person: '/struktur', partner: '/mitra', album: '/galeri' })[type];
}

function ContentGrid({ items, path, limit }: { items: ContentItem[]; path: string; limit?: number }) {
  const shown = limit ? items.slice(0, limit) : items;
  return shown.length ? <div className="content-grid">{shown.map((item) => <ItemCard key={item.id} item={item} detailPath={path}/>)}</div> : <div className="notice">Belum ada konten yang diterbitkan.</div>;
}

function HealthPill() {
  const health = useHealthCheck();
  return <span className={`health-pill ${health.isError ? 'offline' : 'online'}`}><i/> {health.isLoading ? 'Memeriksa layanan' : health.isError ? 'Layanan belum terhubung' : 'Layanan aktif'}</span>;
}

function HomePage() {
  const { isSignedIn } = useAuth();
  useEffect(() => { document.title = 'GEKRAFS Aceh — CMS'; }, []);
  return <main className="cms-welcome">
    <header className="cms-welcome-header"><img src={`${basePath}/gekrafs-aceh.png`} alt="GEKRAFS Aceh"/><span>PORTAL PENGELOLAAN</span></header>
    <section className="cms-welcome-panel">
      <div className="cms-welcome-mark"><span className="eyebrow">GEKRAFS ACEH</span><h1>Ruang pengelola<br/><em>informasi resmi.</em></h1><p>Portal internal untuk mengelola publikasi, struktur kepengurusan, dokumentasi, dan akses pengelola GEKRAFS Aceh.</p>
      <div className="cms-welcome-actions">{isSignedIn ? <Link href="/admin" className="button button-dark">Lanjutkan ke CMS <ArrowRight size={16}/></Link> : <Link href="/sign-in" className="button button-dark">Masuk ke CMS <ArrowRight size={16}/></Link>}</div>
      {!isSignedIn && <p className="cms-welcome-note"><ShieldCheck size={15}/> Akses hanya untuk pengelola yang telah diundang.</p>}
      </div>
      <div className="cms-welcome-aside"><div className="cms-orbit"><img src={`${basePath}/logo-gekrafs.png`} alt=""/></div><div className="cms-aside-caption"><span>RUANG KERJA</span><strong>Konten · Galeri · Akses</strong></div></div>
    </section>
    <footer className="cms-welcome-footer"><span>GEKRAFS Aceh</span><span>Portal pengelolaan konten</span></footer>
  </main>;
}

function AboutPage() {
  const { items, isLoading, error } = usePublicItems('page');
  const about = items.find((item) => item.slug === 'tentang');
  const paragraphs = about?.body?.split(/\n+/).filter(Boolean) ?? [];
  return <Layout><div className="page-hero"><div className="wrap"><SectionIntro eyebrow="TENTANG GEKRAFS ACEH" title={about?.title || 'Tentang GEKRAFS Aceh'} summary={about?.excerpt || 'Profil resmi akan ditampilkan setelah informasi terverifikasi dan diterbitkan.'}/>{!about && <span className="sample-tag">CONTOH KONTEN — PERLU DISESUAIKAN</span>}</div></div>
    <section className="section-pad"><div className="wrap about-grid"><div className="about-marker"><img src={`${basePath}/logo-gekrafs.png`} alt="Logo GEKRAFS"/></div><div className="prose"><span className="eyebrow">PROFIL ORGANISASI</span><h2>Ekosistem kuat dimulai dari <em>ruang yang terbuka.</em></h2>{isLoading ? <PageState loading/> : error ? <PageState error={error}/> : paragraphs.length ? paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>) : <p>Profil resmi belum tersedia. Informasi latar belakang, visi, misi, dan nilai organisasi akan ditampilkan setelah terverifikasi.</p>}</div></div></section>
    <section className="section-pad soft-section"><div className="wrap values-grid"><div><span className="eyebrow">CONTOH NILAI KOLABORASI</span><h2>Berangkat dari potensi,<br/><em>bertumbuh bersama.</em></h2><p className="demo-note">Nilai berikut merupakan contoh dan perlu disesuaikan dengan ketetapan resmi organisasi.</p></div><div className="value-list"><div><b>01</b><section><h3>Terbuka</h3><p>Mendengar beragam perspektif dan membuka peluang partisipasi yang setara.</p></section></div><div><b>02</b><section><h3>Kolaboratif</h3><p>Membangun karya dan inisiatif melalui pertemuan lintas komunitas.</p></section></div><div><b>03</b><section><h3>Berakar lokal</h3><p>Menghargai kekayaan identitas, cerita, dan potensi dari seluruh Aceh.</p></section></div></div></div></section>
  </Layout>;
}

function StructurePage() {
  const leadership = useGetPublicLeadership();
  const leadershipData = leadership.data && typeof leadership.data === 'object' ? leadership.data : null; const terms = (Array.isArray(leadershipData?.terms) ? [...leadershipData.terms] : []).filter((term) => term.status === 'published' || term.status === 'archived').sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const legacyProfiles = leadership.data?.legacyProfiles || [];
  const dateRange = (startsOn?: string | null, endsOn?: string | null) => {
    const format = (value?: string | null) => value ? new Date(value).toLocaleDateString('id-ID', { year: 'numeric', month: 'long' }) : '';
    return [format(startsOn), format(endsOn)].filter(Boolean).join(' — ') || 'Masa kepengurusan belum dicantumkan';
  };
  return <Layout><div className="page-hero"><div className="wrap"><SectionIntro eyebrow="STRUKTUR ORGANISASI" title="Saling melengkapi, bergerak sebagai satu." summary="Halaman ini menampilkan data susunan organisasi yang telah disetujui dan diterbitkan melalui CMS."/></div></div>
    <section className="section-pad"><div className="wrap">
      {leadership.isLoading ? <PageState loading/> : leadership.error ? <div className="notice notice-error" role="alert"><CircleAlert size={18}/>Data struktur belum dapat dimuat. Silakan muat ulang halaman.</div> : <>
        {terms.length ? <div className="leadership-terms">{terms.map((term) => {
          const members = (Array.isArray(term.members) ? [...term.members] : []).filter((member) => member.status === 'published' || (term.status === 'archived' && member.status === 'archived')).sort((a, b) => (a.hierarchyLevel ?? 0) - (b.hierarchyLevel ?? 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          return <section className="leadership-term" key={term.id} data-testid={`section-leadership-term-${term.id}`}>
            <header className="leadership-term-heading"><div><span className="eyebrow">{term.status === 'published' ? 'PERIODE TERBIT' : 'ARSIP PERIODE'}</span><h2 data-testid={`text-term-name-${term.id}`}>{term.name}</h2><p>{dateRange(term.startsOn, term.endsOn)}</p></div><span className={`status-badge status-${term.status}`} data-testid={`status-term-${term.id}`}>{leadershipStatusLabel(term.status)}</span></header>
            {members.length ? <div className="leadership-member-grid">{members.map((member) => <article className="leadership-member-card" key={member.id} data-testid={`card-leadership-member-${member.id}`}>
              {member.photoUrl ? <img className="leadership-photo" src={member.photoUrl} alt={`Foto ${member.name}`} data-testid={`img-member-${member.id}`}/> : <div className="leadership-avatar" aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</div>}
              <div className="leadership-member-copy"><span className="org-level">{member.role || 'Jabatan belum dicantumkan'}</span><span className="member-hierarchy">Tingkat {member.hierarchyLevel}</span><h3 data-testid={`text-member-name-${member.id}`}>{member.name}</h3>{member.division && <span className="member-division">{member.division}</span>}{member.bio && <p>{member.bio}</p>}</div>
            </article>)}</div> : <div className="notice">Belum ada anggota pada periode ini.</div>}
          </section>;
        })}</div> : <div className="structure-empty"><CircleAlert size={22}/><h2>Susunan pengurus belum tersedia</h2><p>Periode dan anggota akan tampil setelah data resmi diterbitkan.</p></div>}
        {legacyProfiles.length > 0 && <section className="legacy-profiles" data-testid="section-legacy-profiles"><div className="section-heading"><div><span className="eyebrow">PROFIL LAMA</span><h2>Profil terbit <em>tanpa periode.</em></h2></div><span className="legacy-label">Data CMS lama</span></div><p className="legacy-intro">Profil ini berasal dari konten pengurus yang sudah diterbitkan sebelum data periode dikelola. Profil ditampilkan terpisah karena belum dipetakan ke periode kepengurusan.</p><div className="leadership-member-grid">{legacyProfiles.map((person) => <article className="leadership-member-card legacy-card" key={person.id} data-testid={`card-legacy-profile-${person.id}`}>{person.imageUrl ? <img className="leadership-photo" src={person.imageUrl} alt={`Foto ${person.title}`}/> : <div className="leadership-avatar" aria-hidden="true">{person.title.slice(0, 1).toUpperCase()}</div>}<div className="leadership-member-copy"><span className="org-level">{person.category || 'Profil lama'}</span><h3>{person.title}</h3>{person.body && <p>{person.body}</p>}</div></article>)}</div></section>}
      </>}
      <div className="structure-caption"><CircleAlert size={17}/> Susunan organisasi hanya menampilkan data yang dikelola dan diterbitkan melalui CMS.</div>
    </div></section>
  </Layout>;
}

function ListingPage({ type }: { type: ContentType }) {
  const { data, isLoading, error, items } = usePublicItems(type);
  const title = type === 'article' ? 'Berita & Wawasan' : type === 'activity' ? 'Aktivitas Komunitas' : type === 'program' ? 'Program Kreatif' : type === 'partner' ? 'Mitra Kolaborasi' : 'Galeri Kegiatan';
  const summary = type === 'article' ? 'Kabar, cerita, dan perspektif tentang perkembangan ekosistem kreatif.' : type === 'activity' ? 'Dokumentasi kegiatan, ruang temu, dan inisiatif bersama komunitas.' : type === 'program' ? 'Ruang belajar, pengembangan kapasitas, dan inisiatif untuk pelaku kreatif.' : type === 'partner' ? 'Organisasi yang berkolaborasi untuk menguatkan ekonomi kreatif.' : 'Dokumentasi visual dari aktivitas dan inisiatif GEKRAFS Aceh.';
  return <Layout><div className="page-hero"><div className="wrap"><SectionIntro eyebrow={typeLabel(type).toUpperCase()} title={title} summary={summary}/></div></div><section className="section-pad"><div className="wrap listing-wrap"><PageState loading={isLoading} error={error}><ContentGrid items={items} path={contentPath(type)}/></PageState>{data?.length === 0 && !isLoading && !error && <p className="demo-note">Contoh tampilan — konten ini bukan pengumuman atau informasi resmi.</p>}</div></section></Layout>;
}

function DetailPage({ type }: { type: ContentType }) {
  const [location] = useLocation();
  const slug = location.split('/').filter(Boolean).at(-1);
  const { data, isLoading, error, items } = usePublicItems(type);
  const item = items.find((entry) => entry.slug === slug);
  useEffect(() => {
    const title = item ? `${item.title} | GEKRAFS Aceh` : `${typeLabel(type)} | GEKRAFS Aceh`;
    document.title = title;
    if (item?.excerpt) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', item.excerpt.slice(0, 160));
      document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
      document.querySelector('meta[property="og:description"]')?.setAttribute('content', item.excerpt.slice(0, 160));
    }
  }, [item, type]);
  return <Layout><section className="section-pad detail-section"><div className="wrap detail-wrap"><Link href={contentPath(type)} className="back-link">← Kembali ke {typeLabel(type).toLowerCase()}</Link><PageState loading={isLoading} error={error} empty={Boolean(data?.length && !item)}>{item && <article><span className="eyebrow">{item.category || typeLabel(type)}</span><h1>{item.title}</h1><p className="detail-excerpt">{item.excerpt}</p><div className="detail-meta"><Clock3 size={15}/> {item.publishedAt ? new Date(item.publishedAt).toLocaleDateString('id-ID', { dateStyle: 'long' }) : 'Informasi komunitas'}</div>{item.imageUrl && <img className="detail-image" src={item.imageUrl} alt=""/>}<div className="prose detail-body">{(item.body || item.excerpt || '').split('\n').filter(Boolean).map((part, i) => <p key={i}>{part}</p>)}</div>{item.id < 0 && <p className="demo-note">Konten contoh — bukan informasi resmi.</p>}</article>}</PageState></div></section></Layout>;
}

function ContactPage() {
  const mutation = useSubmitContact();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState('');
  const denied = (mutation.error as { status?: number } | null)?.status === 401 || (mutation.error as { status?: number } | null)?.status === 403;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSent(false); setFormError('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const values = { name: String(form.get('name') || '').trim(), email: String(form.get('email') || '').trim(), organization: String(form.get('organization') || '').trim() || null, message: String(form.get('message') || '').trim() };
    if (!formElement.checkValidity()) { formElement.reportValidity(); return; }
    if (values.name.length < 2 || values.message.length < 10) { setFormError('Periksa kembali nama dan pesan. Pesan minimal 10 karakter.'); return; }
    mutation.mutate({ data: values }, { onSuccess: (result) => { if (result.ok) { setSent(true); formElement.reset(); } else setFormError('Pesan belum berhasil dikirim. Silakan coba kembali.'); }, onError: () => setFormError('Pesan belum berhasil dikirim. Silakan coba kembali.') });
  };
  return <Layout><div className="page-hero"><div className="wrap"><SectionIntro eyebrow="KONTAK & KOLABORASI" title="Mari mulai percakapan." summary="Punya gagasan, ingin bertanya, atau membuka peluang kolaborasi? Kirim pesan melalui formulir ini." /></div></div><section className="section-pad"><div className="wrap contact-grid"><div className="contact-copy"><span className="eyebrow">TERBUKA UNTUK BERKOLABORASI</span><h2>Setiap kolaborasi dimulai dari <em>satu percakapan.</em></h2><p>Ceritakan ide atau kebutuhan Anda. Tim GEKRAFS Aceh dapat meninjau pesan yang masuk melalui formulir ini.</p><div className="contact-detail"><span className="contact-icon"><Send size={17}/></span><div><strong>Sampaikan gagasan</strong><span>Gunakan formulir untuk mengirim pertanyaan atau usulan kolaborasi.</span></div></div><p className="small-note">Formulir ini tidak menampilkan alamat email atau nomor kontak yang belum diverifikasi.</p></div><form className="contact-form" onSubmit={submit} noValidate><span className="eyebrow">FORMULIR PESAN</span><label htmlFor="contact-name">Nama lengkap <span>*</span></label><input id="contact-name" name="name" required minLength={2} maxLength={120} placeholder="Nama Anda" data-testid="input-contact-name"/><label htmlFor="contact-email">Alamat email <span>*</span></label><input id="contact-email" name="email" type="email" required maxLength={254} placeholder="nama@email.com" data-testid="input-contact-email"/><label htmlFor="contact-organization">Organisasi <small>(opsional)</small></label><input id="contact-organization" name="organization" maxLength={180} placeholder="Komunitas atau organisasi" data-testid="input-contact-organization"/><label htmlFor="contact-message">Pesan <span>*</span></label><textarea id="contact-message" name="message" required minLength={10} maxLength={3000} rows={5} placeholder="Ceritakan kebutuhan atau gagasan kolaborasi Anda..." data-testid="input-contact-message"/>{formError && <p className="form-error" role="alert">{denied ? 'Akses ditolak oleh layanan. Silakan masuk kembali atau hubungi pengelola.' : formError}</p>}{sent && <p className="form-success" role="status"><Check size={17}/> Pesan Anda berhasil dikirim. Terima kasih telah menghubungi kami.</p>}<button className="button button-dark submit-button" type="submit" disabled={mutation.isPending} data-testid="button-submit-contact">{mutation.isPending ? 'Mengirim...' : 'Kirim pesan'} <ArrowRight size={16}/></button><p className="form-footnote">Kolom bertanda * wajib diisi.</p></form></div></section></Layout>;
}

function AdminGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <div className="auth-loading"><span className="loader"/> Memeriksa sesi...</div>;
  if (!isSignedIn) return <Redirect to="/sign-in"/>;
  return <>{children}</>;
}

function AdminPage() {
  const dashboard = useGetAdminDashboard();
  const role = dashboard.data?.role;
  const [filter, setFilter] = useState<ContentStatus | ''>('');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ContentItem | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const params = { ...(filter ? { status: filter } : {}), ...(search.trim() ? { search: search.trim() } : {}) };
  const content = useGetAdminContent(params);
  const queryClient = useQueryClient();
  const create = useCreateAdminContent();
  const update = useUpdateAdminContent();
  const archive = useDeleteAdminContent();
  const { user } = useUser();
  const { signOut } = useClerk();
  const unauthorized = [dashboard.error, content.error, create.error, update.error, archive.error].some((err) => [401, 403].includes((err as { status?: number } | null)?.status || 0));
  const invalidate = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetAdminContentQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetPublicContentQueryKey() }),
  ]);
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (imageUploading) {
      setActionError('Tunggu sampai unggahan gambar selesai.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') || '').trim();
    const input: ContentInput = {
      type: String(form.get('type') || 'article') as ContentType,
      title,
      slug: String(form.get('slug') || '').trim() || title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      excerpt: String(form.get('excerpt') || '').trim() || null,
      body: String(form.get('body') || '').trim() || null,
      category: String(form.get('category') || '').trim() || null,
      imageUrl: String(form.get('imageUrl') || '').trim() || null,
    };
    setActionError(''); setActionMessage('');
    if (editing) {
      const contentUpdate = { title: input.title, slug: input.slug, excerpt: input.excerpt, body: input.body, category: input.category, imageUrl: input.imageUrl };
      const statusChangeAllowed = role === 'super_admin' || role === 'editor';
      update.mutate({ id: editing.id, data: statusChangeAllowed ? { ...contentUpdate, status: String(form.get('status') || editing.status) as ContentStatus } : contentUpdate }, {
        onSuccess: async () => { await invalidate(); setEditing(null); setImageUploading(false); setActionMessage('Perubahan konten berhasil disimpan.'); },
        onError: () => setActionError('Konten gagal diperbarui. Periksa akses dan coba kembali.'),
      });
    } else {
      create.mutate({ data: input }, {
        onSuccess: async () => { await invalidate(); setCreateOpen(false); setImageUploading(false); setActionMessage('Konsep konten berhasil dibuat.'); },
        onError: () => setActionError('Konsep gagal dibuat. Periksa akses dan coba kembali.'),
      });
    }
  };
  const changeStatus = (item: ContentItem, status: ContentStatus) => {
    if (role === 'editor' && (!['draft', 'review'].includes(item.status) || !['draft', 'review'].includes(status))) return;
    setActionError(''); setActionMessage('');
    update.mutate({ id: item.id, data: { status } }, {
      onSuccess: async () => { await invalidate(); setActionMessage(`Status “${item.title}” diperbarui menjadi ${statusLabel(status)}.`); },
      onError: () => setActionError('Status gagal diperbarui. Periksa akses dan coba kembali.'),
    });
  };
  const doArchive = (item: ContentItem) => {
    if (!window.confirm(`Arsipkan “${item.title}”?`)) return;
    setActionError(''); setActionMessage('');
    archive.mutate({ id: item.id }, {
      onSuccess: async () => { await invalidate(); setActionMessage('Konten berhasil diarsipkan.'); },
      onError: () => setActionError('Konten gagal diarsipkan. Periksa akses dan coba kembali.'),
    });
  };
  const stats = dashboard.data;
  return <div className="admin-area"><header className="admin-top"><Link href="/" className="admin-logo"><img src={`${basePath}/gekrafs-aceh.png`} alt=""/> <span>GEKRAFS <small>CMS ACEH</small></span></Link><div className="admin-user"><span>{user?.firstName || user?.primaryEmailAddress?.emailAddress || 'Pengelola'}</span><button type="button" onClick={() => { queryClient.clear(); void signOut({ redirectUrl: basePath || '/' }); }} className="quiet-button">Keluar</button></div></header>
    <main className="admin-main" data-role={role || 'loading'}><div className="admin-heading"><div><span className="eyebrow">RUANG PENGELOLA</span><h1>Ringkasan konten</h1><p>Kelola naskah, program, dan publikasi GEKRAFS Aceh.</p></div><div className="admin-heading-actions">{(role === 'super_admin' || role === 'editor') && <Link href="/admin/galeri" className="button button-outline-admin" data-testid="link-gallery-management"><Image size={16}/> Kelola galeri</Link>}{(role === 'super_admin' || role === 'editor') && <button type="button" className="button button-dark" onClick={() => { setEditing(null); setCreateOpen(true); }} data-testid="button-create-content"><Plus size={17}/> Konten baru</button>}</div></div>
      {unauthorized && <div className="notice notice-error" role="alert"><CircleAlert/> Akses ditolak. Sesi ini tidak memiliki izin untuk mengelola konten. Tidak ada perubahan yang disimpan.</div>}
      {actionError && !unauthorized && <div className="notice notice-error" role="alert"><CircleAlert size={18}/>{actionError}</div>}
      {actionMessage && <div className="notice notice-success" role="status"><Check size={18}/>{actionMessage}</div>}
      <PageState loading={dashboard.isLoading} error={dashboard.error}>
        <div className="stats-grid">
          <Stat label="Berita terbit" value={stats?.articles ?? 0} icon={<FileText/>}/>
          <Stat label="Aktivitas" value={stats?.activities ?? 0} icon={<Sparkles/>}/>
          <Stat label="Program" value={stats?.programs ?? 0} icon={<Layers3/>}/>
          <Stat label="Konsep" value={stats?.drafts ?? 0} icon={<Image/>}/>
        </div>
        <div className="admin-recent">
          <div><span className="eyebrow">TERBARU</span><h2>Aktivitas konten terkini</h2></div>
          {stats?.recent?.length ? <div className="recent-list">{stats.recent.slice(0, 5).map((item) => <div key={item.id}>
            <span className="recent-icon"><FileText size={17}/></span>
            <div><strong>{item.title}</strong><small>{typeLabel(item.type)} · {statusLabel(item.status)}</small></div>
            {(role === 'super_admin' || (role === 'editor' && item.status !== 'archived')) && <button type="button" onClick={() => setEditing(item)} aria-label={`Sunting ${item.title}`} data-testid={`button-edit-recent-${item.id}`}>Sunting <ArrowUpRight size={15}/></button>}
          </div>)}</div> : <div className="notice">Belum ada aktivitas konten.</div>}
        </div>
      </PageState>
      {role === 'super_admin' && <ContactInbox/>}
      {role === 'super_admin' && <AdminAccessPanel currentUserId={user?.id}/>}
      {(role === 'super_admin' || role === 'editor') && <LeadershipManager role={role}/>}
      <section className="admin-content"><div className="admin-section-title"><div><span className="eyebrow">PERPUSTAKAAN CMS</span><h2>Semua konten</h2></div><button type="button" className="refresh-button" onClick={() => { content.refetch(); dashboard.refetch(); }} data-testid="button-refresh-content">Muat ulang</button></div><div className="content-filters"><label className="search-field"><span className="sr-only">Cari konten</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari judul konten..." data-testid="input-search-content"/></label><label><span className="sr-only">Saring status</span><select value={filter} onChange={(event) => setFilter(event.target.value as ContentStatus | '')} data-testid="select-content-status"><option value="">Semua status</option><option value="draft">Konsep</option><option value="review">Dalam tinjauan</option><option value="published">Terbit</option><option value="archived">Diarsipkan</option></select></label></div>
        {content.error && <PageState error={content.error}/>}
        {content.isLoading && <PageState loading/>}
        {content.data && content.data.length === 0 && <PageState empty/>}
        {content.data && content.data.length > 0 && (
          <div className="table-wrap">
            <table className="cms-table">
              <thead><tr><th>Judul</th><th>Jenis</th><th>Status</th><th>Diperbarui</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>{(Array.isArray(content.data)?content.data:[]).map((item) => {
                const canEdit = role === 'super_admin' || (role === 'editor' && item.status !== 'archived');
                const canManageStatus = role === 'super_admin' ||
                  (role === 'publisher' && item.status !== 'archived') ||
                  (role === 'editor' && ['draft', 'review'].includes(item.status));
                return <tr key={item.id} data-testid={`row-content-${item.id}`}>
                  <td><strong>{item.title}</strong><small>/{item.slug}</small></td>
                  <td>{typeLabel(item.type)}</td>
                  <td><span className={`status-badge status-${item.status}`}>{statusLabel(item.status)}</span></td>
                  <td>{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString('id-ID') : '—'}</td>
                  <td><div className="row-actions">
                    {canEdit && <button type="button" onClick={() => setEditing(item)} data-testid={`button-edit-content-${item.id}`}>Sunting</button>}
                    {canManageStatus && <select aria-label={`Ubah status ${item.title}`} value={item.status} onChange={(event) => changeStatus(item, event.target.value as ContentStatus)} data-testid={`select-status-${item.id}`}>
                      <option value={item.status}>{statusLabel(item.status)}</option>
                      {role === 'editor' ? <>
                        {item.status !== 'draft' && <option value="draft">Konsep</option>}
                        {item.status !== 'review' && <option value="review">Dalam tinjauan</option>}
                      </> : <>
                        {item.status !== 'draft' && <option value="draft">Konsep</option>}
                        {item.status !== 'review' && <option value="review">Dalam tinjauan</option>}
                        {item.status !== 'published' && <option value="published">Terbitkan</option>}
                        {role === 'super_admin' && item.status !== 'archived' && <option value="archived">Arsipkan</option>}
                      </>}
                    </select>}
                    {role === 'super_admin' && <button type="button" className="archive-action" onClick={() => doArchive(item)} data-testid={`button-archive-content-${item.id}`}>Arsip</button>}
                  </div></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
    {(createOpen || editing) && <ContentDialog item={editing} role={role} busy={create.isPending || update.isPending} uploading={imageUploading} onUploadingChange={setImageUploading} onClose={() => { setCreateOpen(false); setEditing(null); setImageUploading(false); }} onSubmit={save}/>}
  </div>;
}

function AdminAccessPanel({ currentUserId }: { currentUserId?: string }) {
  const queryClient = useQueryClient();
  const usersQuery = useGetAdminUsers();
  const auditQuery = useGetAdminAuditEvents({ limit: 50 });
  const createInvitation = useCreateAdminInvitation();
  const updateUser = useUpdateAdminUser();
  const revokeInvitation = useRevokeAdminInvitation();
  const [emailAddress, setEmailAddress] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('editor');
  const [confirmation, setConfirmation] = useState<{ email: string; role: AdminRole } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const invalidateAccess = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetAdminUsersQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetAdminAuditEventsQueryKey({ limit: 50 }) }),
    ]);
  };
  const roleText = (role: AdminRole | null) => role === 'super_admin' ? 'Super Admin' : role === 'publisher' ? 'Publisher' : role === 'editor' ? 'Editor' : 'Belum diberi akses';
  const auditActionText = (action: string) => {
    const key = action.toLowerCase().replace(/[_:.-]+/g, ' ');
    if (key.includes('invitation') || key.includes('invite')) return key.includes('revoke') || key.includes('cancel') ? 'Undangan dibatalkan' : 'Undangan dibuat';
    if (key.includes('role')) return 'Peran akun diubah';
    if (key.includes('deactiv') || key.includes('ban')) return 'Akun dinonaktifkan';
    if (key.includes('activ')) return 'Akun diaktifkan kembali';
    if (key.includes('publish') || key.includes('status')) return 'Status publikasi diubah';
    if (key.includes('content')) return 'Konten diperbarui';
    return 'Perubahan administratif';
  };
  const updateRole = (account: AdminUser, nextRole: AdminRole) => {
    if (account.role === nextRole || !window.confirm(`Ubah peran ${account.emailAddress || account.id} menjadi ${roleText(nextRole)}? Perubahan ini memengaruhi akses CMS akun tersebut.`)) return;
    setError(''); setNotice('');
    updateUser.mutate({ id: account.id, data: { role: nextRole } }, {
      onSuccess: async () => { await invalidateAccess(); setNotice(`Peran ${account.emailAddress || account.id} diperbarui menjadi ${roleText(nextRole)}.`); },
      onError: () => setError('Peran belum berhasil diperbarui. Periksa akses dan coba kembali.'),
    });
  };
  const toggleAccount = (account: AdminUser) => {
    const nextActive = account.banned;
    const action = nextActive ? 'aktifkan kembali' : 'nonaktifkan';
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} akses ${account.emailAddress || account.id}? ${nextActive ? 'Akun akan dapat masuk kembali.' : 'Akun tidak dapat masuk ke CMS selama dinonaktifkan.'}`)) return;
    setError(''); setNotice('');
    updateUser.mutate({ id: account.id, data: { active: nextActive } }, {
      onSuccess: async () => { await invalidateAccess(); setNotice(`Akses ${account.emailAddress || account.id} berhasil ${nextActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`); },
      onError: () => setError('Status akses belum berhasil diubah. Periksa akses dan coba kembali.'),
    });
  };
  const sendInvitation = () => {
    if (!confirmation) return;
    setError(''); setNotice('');
    createInvitation.mutate({ data: { emailAddress: confirmation.email, role: confirmation.role, redirectUrl: new URL(`${basePath}/sign-up`, window.location.origin).toString() } }, {
      onSuccess: async () => { const invited = confirmation.email; setConfirmation(null); setEmailAddress(''); await invalidateAccess(); setNotice(`Undangan untuk ${invited} berhasil dikirim.`); },
      onError: () => setError('Undangan gagal dikirim. Tidak ada perubahan akses yang diterapkan. Periksa alamat email dan coba kembali.'),
    });
  };
  const revoke = (invitationId: string, address: string) => {
    if (!window.confirm(`Batalkan undangan untuk ${address}? Penerima tidak lagi dapat menggunakan tautan undangan tersebut.`)) return;
    setError(''); setNotice('');
    revokeInvitation.mutate({ id: invitationId }, {
      onSuccess: async () => { await invalidateAccess(); setNotice(`Undangan untuk ${address} berhasil dibatalkan.`); },
      onError: () => setError('Undangan belum berhasil dibatalkan. Periksa akses dan coba kembali.'),
    });
  };
  const users = usersQuery.data?.users ?? [];
  const invitations = usersQuery.data?.invitations ?? [];
  return <section className="admin-content access-panel" aria-labelledby="access-title" data-testid="panel-admin-access">
    <div className="admin-section-title access-title"><div><span className="eyebrow">TATA KELOLA AKUN</span><h2 id="access-title">Akses & jejak audit</h2><p>Kelola siapa yang dapat menyunting dan menerbitkan informasi resmi.</p></div><button type="button" className="refresh-button" onClick={() => { usersQuery.refetch(); auditQuery.refetch(); }} data-testid="button-refresh-access"><RotateCcw size={14}/> Muat ulang</button></div>
    {error && <div className="access-feedback access-error" role="alert" data-testid="status-access-error"><CircleAlert size={17}/>{error}</div>}
    {notice && <div className="access-feedback access-success" role="status" data-testid="status-access-success"><Check size={17}/>{notice}</div>}
    <div className="access-grid">
      <div className="access-card">
        <div className="access-card-heading"><div><span className="access-icon"><UserPlus size={17}/></span><div><h3>Undang pengelola</h3><p>Undangan dikirim melalui email setelah konfirmasi.</p></div></div></div>
        <form className="invite-form" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; if (!form.checkValidity()) { form.reportValidity(); return; } setError(''); setNotice(''); setConfirmation({ email: emailAddress.trim(), role: inviteRole }); }}>
          <label htmlFor="admin-invite-email">Alamat email</label><input id="admin-invite-email" type="email" required maxLength={254} value={emailAddress} onChange={(event) => setEmailAddress(event.target.value)} placeholder="nama@organisasi.id" data-testid="input-admin-invite-email"/>
          <label htmlFor="admin-invite-role">Peran awal</label><select id="admin-invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as AdminRole)} data-testid="select-admin-invite-role"><option value="editor">Editor — menyusun dan meninjau draf</option><option value="publisher">Publisher — mengatur status publikasi</option><option value="super_admin">Super Admin — akses penuh</option></select>
          <button className="button button-dark" type="submit" disabled={!emailAddress.trim() || createInvitation.isPending} data-testid="button-prepare-invitation"><Mail size={15}/> Tinjau undangan</button>
        </form>
      </div>
      <div className="access-card access-policy">
        <span className="access-icon"><ShieldCheck size={18}/></span><div><h3>Prinsip akses</h3><p><strong>Editor</strong> membuat dan menyunting konten, lalu memindahkannya antara konsep dan tinjauan.</p><p><strong>Publisher</strong> hanya mengubah status publikasi.</p><p><strong>Super Admin</strong> mengelola akun serta seluruh fungsi CMS.</p></div>
      </div>
    </div>
    <div className="access-list-section">
      <div className="access-subheading"><div><UserRound size={17}/><h3>Akun terdaftar</h3></div><span data-testid="text-admin-user-count">{users.length} akun</span></div>
      {usersQuery.isLoading ? <div className="access-skeleton" aria-label="Memuat daftar akun"><i/><i/><i/></div> : usersQuery.error ? <div className="access-inline-error" role="alert"><span>Akun belum dapat dimuat.</span><button type="button" onClick={() => usersQuery.refetch()} data-testid="button-retry-admin-users">Coba lagi</button></div> : users.length === 0 ? <div className="access-empty" data-testid="state-empty-admin-users"><UserRound size={19}/><span><strong>Belum ada akun pengelola</strong><small>Akun akan muncul di sini setelah undangan diterima.</small></span></div> : <div className="table-wrap access-table-wrap"><table className="access-table"><thead><tr><th>Akun</th><th>Peran</th><th>Status</th><th>Bergabung</th><th>Aksi</th></tr></thead><tbody>{users.map((account) => { const isSelf = account.id === currentUserId; return <tr key={account.id} data-testid={`row-admin-user-${account.id}`}><td><strong>{[account.firstName, account.lastName].filter(Boolean).join(' ') || 'Nama belum tersedia'}{isSelf && <span className="self-account-tag"> · akun Anda</span>}</strong><small>{account.emailAddress || account.id}</small></td><td><select aria-label={`Ubah peran ${account.emailAddress || account.id}`} value={account.role || 'none'} disabled={updateUser.isPending || isSelf} onChange={(event) => { if (event.target.value !== 'none') updateRole(account, event.target.value as AdminRole); }} data-testid={`select-admin-role-${account.id}`}>{!account.role && <option value="none" disabled>Belum diberi akses</option>}<option value="editor">Editor</option><option value="publisher">Publisher</option><option value="super_admin">Super Admin</option></select></td><td><span className={`account-state ${account.banned ? 'is-inactive' : 'is-active'}`} data-testid={`status-admin-user-${account.id}`}><i/>{account.banned ? 'Nonaktif' : 'Aktif'}</span></td><td>{account.createdAt ? new Date(account.createdAt).toLocaleDateString('id-ID', { dateStyle: 'medium' }) : '—'}</td><td><button type="button" className={account.banned ? 'access-action' : 'access-action danger'} onClick={() => toggleAccount(account)} disabled={updateUser.isPending || isSelf} data-testid={`button-toggle-admin-user-${account.id}`}>{account.banned ? <><RotateCcw size={14}/> Aktifkan</> : <><Ban size={14}/> Nonaktifkan</>}</button></td></tr>;})}</tbody></table></div>}
    </div>
    <div className="access-list-section invitation-list">
      <div className="access-subheading"><div><Mail size={16}/><h3>Undangan tertunda</h3></div><span data-testid="text-admin-invitation-count">{invitations.filter((item) => item.status === 'pending').length} menunggu</span></div>
      {usersQuery.isLoading ? <div className="access-skeleton short" aria-label="Memuat undangan"><i/><i/></div> : usersQuery.error ? <div className="access-muted">Undangan belum dapat dimuat.</div> : invitations.filter((item) => item.status === 'pending').length === 0 ? <div className="access-empty compact" data-testid="state-empty-admin-invitations"><Mail size={18}/><span><strong>Tidak ada undangan tertunda</strong><small>Undangan aktif akan muncul di bagian ini.</small></span></div> : <div className="invitation-list-items">{invitations.filter((item) => item.status === 'pending').map((invitation) => <article key={invitation.id} className="invitation-row" data-testid={`row-admin-invitation-${invitation.id}`}><div><strong>{invitation.emailAddress}</strong><small>{roleText(invitation.role)} · dibuat {new Date(invitation.createdAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}</small></div><span className="pending-tag">Menunggu</span><button type="button" className="access-action danger" onClick={() => revoke(invitation.id, invitation.emailAddress)} disabled={revokeInvitation.isPending} data-testid={`button-revoke-invitation-${invitation.id}`}><X size={14}/> Batalkan undangan</button></article>)}</div>}
    </div>
    <div className="access-list-section audit-section">
      <div className="access-subheading"><div><History size={17}/><h3>Jejak akses & publikasi</h3></div><span>50 peristiwa terbaru</span></div>
      {auditQuery.isLoading ? <div className="access-skeleton" aria-label="Memuat jejak audit"><i/><i/><i/></div> : auditQuery.error ? <div className="access-inline-error" role="alert"><span>Jejak audit belum dapat dimuat.</span><button type="button" onClick={() => auditQuery.refetch()} data-testid="button-retry-admin-audit">Coba lagi</button></div> : auditQuery.data?.length ? <div className="audit-list">{auditQuery.data.map((event) => <article className="audit-event" key={event.id} data-testid={`row-admin-audit-${event.id}`}><span className={`audit-outcome outcome-${event.outcome}`}><i/></span><div className="audit-event-main"><div className="audit-event-top"><strong>{auditActionText(event.action)}</strong><time>{new Date(event.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time></div><p>{event.targetType}{event.targetId ? ` · ${event.targetId}` : ''} <span>oleh {event.actorUserId}</span></p>{(Object.keys(event.details || {}).length > 0 || event.beforeState || event.afterState) && <details><summary data-testid={`button-audit-details-${event.id}`}>Lihat rincian</summary><pre>{JSON.stringify({ sebelum: event.beforeState, sesudah: event.afterState, rincian: event.details }, null, 2)}</pre></details>}</div><span className={`audit-result result-${event.outcome}`}>{event.outcome === 'success' ? 'Berhasil' : event.outcome === 'failed' ? 'Gagal' : 'Menunggu'}</span></article>)}</div> : <div className="access-empty" data-testid="state-empty-admin-audit"><History size={19}/><span><strong>Belum ada peristiwa audit</strong><small>Perubahan akses dan publikasi akan tercatat di sini.</small></span></div>}
    </div>
    {confirmation && <div className="dialog-scrim invite-confirm-scrim" role="presentation"><section className="content-dialog invite-confirm" role="alertdialog" aria-modal="true" aria-labelledby="invite-confirm-title"><div className="dialog-heading"><div><span className="eyebrow">KONFIRMASI PENGIRIMAN</span><h2 id="invite-confirm-title">Periksa undangan</h2></div><button type="button" className="icon-button" aria-label="Tutup konfirmasi" onClick={() => setConfirmation(null)} disabled={createInvitation.isPending} data-testid="button-close-invitation-confirm"><X/></button></div><p>Undangan akan dikirim melalui email dan memberikan akses CMS dengan rincian berikut:</p><dl><div><dt>Penerima</dt><dd data-testid="text-confirm-invite-email">{confirmation.email}</dd></div><div><dt>Peran</dt><dd data-testid="text-confirm-invite-role">{roleText(confirmation.role)}</dd></div></dl><div className="invite-warning"><CircleAlert size={17}/><span>Pastikan alamat penerima dan peran sudah benar. Tindakan ini akan mengirim email undangan.</span></div><div className="dialog-actions"><button type="button" className="quiet-button" onClick={() => setConfirmation(null)} disabled={createInvitation.isPending} data-testid="button-cancel-invitation">Kembali</button><button type="button" className="button button-dark" onClick={sendInvitation} disabled={createInvitation.isPending} data-testid="button-confirm-invitation">{createInvitation.isPending ? 'Mengirim undangan…' : 'Konfirmasi & kirim'}</button></div></section></div>}
  </section>;
}

function LeadershipManager({ role }: { role: AdminRole }) {
  const query = useGetAdminLeadership();
  const queryClient = useQueryClient();
  const createTerm = useCreateLeadershipTerm();
  const updateTerm = useUpdateLeadershipTerm();
  const createMember = useCreateLeadershipMember();
  const updateMember = useUpdateLeadershipMember();
  const [termEditor, setTermEditor] = useState<LeadershipTerm | 'new' | null>(null);
  const [memberEditor, setMemberEditor] = useState<{ member: LeadershipMember | null; termId: number } | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const unauthorized = [query.error, createTerm.error, updateTerm.error, createMember.error, updateMember.error].some((err) => [401, 403].includes((err as { status?: number } | null)?.status || 0));
  const invalidate = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetAdminLeadershipQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetPublicLeadershipQueryKey() }),
  ]);
  const prepareAction = () => { setMessage(''); setErrorMessage(''); };
  const submitTerm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: LeadershipTermInput = {
      name: String(form.get('name') || '').trim(),
      startsOn: String(form.get('startsOn') || '') || null,
      endsOn: String(form.get('endsOn') || '') || null,
      sortOrder: Number(form.get('sortOrder') || 0),
    };
    prepareAction();
    const success = async () => { await invalidate(); setTermEditor(null); setMessage('Periode kepengurusan berhasil disimpan.'); };
    const failure = () => setErrorMessage('Perubahan periode gagal disimpan. Periksa akses dan coba kembali.');
    if (termEditor && termEditor !== 'new') {
      updateTerm.mutate({ termId: termEditor.id, data: input }, { onSuccess: success, onError: failure });
    } else createTerm.mutate({ data: input }, { onSuccess: success, onError: failure });
  };
  const submitMember = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!memberEditor) return;
    if (photoUploading) {
      setErrorMessage('Tunggu sampai unggahan foto selesai.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const input: LeadershipMemberInput = {
      name: String(form.get('name') || '').trim(),
      role: String(form.get('role') || '').trim() || null,
      division: String(form.get('division') || '').trim() || null,
      photoUrl: String(form.get('photoUrl') || '').trim() || null,
      bio: String(form.get('bio') || '').trim() || null,
      hierarchyLevel: Number(form.get('hierarchyLevel') || 0),
      sortOrder: Number(form.get('sortOrder') || 0),
    };
    prepareAction();
    const success = async () => { await invalidate(); setMemberEditor(null); setPhotoUploading(false); setMessage('Data anggota berhasil disimpan.'); };
    const failure = () => setErrorMessage('Perubahan anggota gagal disimpan. Periksa akses dan coba kembali.');
    if (memberEditor.member) updateMember.mutate({ memberId: memberEditor.member.id, data: input }, { onSuccess: success, onError: failure });
    else createMember.mutate({ termId: memberEditor.termId, data: input }, { onSuccess: success, onError: failure });
  };
  const setTermStatus = (term: LeadershipTerm, status: LeadershipStatus) => {
    prepareAction();
    updateTerm.mutate({ termId: term.id, data: { status } }, {
      onSuccess: async () => { await invalidate(); setMessage(`Status periode “${term.name}” diubah menjadi ${leadershipStatusLabel(status).toLowerCase()}.`); },
      onError: () => setErrorMessage('Status periode gagal diubah. Periksa akses dan coba kembali.'),
    });
  };
  const setMemberStatus = (member: LeadershipMember, status: LeadershipStatus) => {
    prepareAction();
    updateMember.mutate({ memberId: member.id, data: { status } }, {
      onSuccess: async () => { await invalidate(); setMessage(`Status anggota “${member.name}” diubah menjadi ${leadershipStatusLabel(status).toLowerCase()}.`); },
      onError: () => setErrorMessage('Status anggota gagal diubah. Periksa akses dan coba kembali.'),
    });
  };
  const moveTerm = (term: LeadershipTerm, direction: number) => {
    const ordered = [...terms];
    const index = ordered.findIndex((item) => item.id === term.id);
    const neighbor = ordered[index + direction];
    if (!neighbor) return;
    prepareAction();
    const [firstOrder, secondOrder] = term.sortOrder === neighbor.sortOrder
      ? direction < 0 ? [Math.max(0, term.sortOrder - 1), neighbor.sortOrder + 1] : [term.sortOrder + 1, Math.max(0, neighbor.sortOrder - 1)]
      : [neighbor.sortOrder, term.sortOrder];
    Promise.all([
      updateTerm.mutateAsync({ termId: term.id, data: { sortOrder: firstOrder } }),
      updateTerm.mutateAsync({ termId: neighbor.id, data: { sortOrder: secondOrder } }),
    ]).then(async () => { await invalidate(); setMessage('Urutan periode diperbarui.'); }).catch(() => setErrorMessage('Urutan periode gagal diperbarui. Periksa akses dan coba kembali.'));
  };
  const moveMember = (member: LeadershipMember, direction: number) => {
    const ordered = membersFor(member.termId).filter((item) => item.hierarchyLevel === member.hierarchyLevel);
    const index = ordered.findIndex((item) => item.id === member.id);
    const neighbor = ordered[index + direction];
    if (!neighbor) return;
    prepareAction();
    const [firstOrder, secondOrder] = member.sortOrder === neighbor.sortOrder
      ? direction < 0 ? [Math.max(0, member.sortOrder - 1), neighbor.sortOrder + 1] : [member.sortOrder + 1, Math.max(0, neighbor.sortOrder - 1)]
      : [neighbor.sortOrder, member.sortOrder];
    Promise.all([
      updateMember.mutateAsync({ memberId: member.id, data: { sortOrder: firstOrder } }),
      updateMember.mutateAsync({ memberId: neighbor.id, data: { sortOrder: secondOrder } }),
    ]).then(async () => { await invalidate(); setMessage('Urutan anggota diperbarui.'); }).catch(() => setErrorMessage('Urutan anggota gagal diperbarui. Periksa akses dan coba kembali.'));
  };
  const busy = createTerm.isPending || updateTerm.isPending || createMember.isPending || updateMember.isPending || photoUploading;
  const terms = [...(query.data?.terms || [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const membersFor = (termId: number) => [...(query.data?.members || [])].filter((member) => member.termId === termId).sort((a, b) => a.hierarchyLevel - b.hierarchyLevel || a.sortOrder - b.sortOrder);
  return <section className="admin-content leadership-admin" data-testid="section-admin-leadership">
    <div className="admin-section-title"><div><span className="eyebrow">DATA RESMI ORGANISASI</span><h2>Periode & susunan pengurus</h2><p>Kelola periode, anggota, dan status publikasi. Data publik hanya mengikuti status terbit.</p></div><button type="button" className="button button-dark" onClick={() => { prepareAction(); setTermEditor('new'); }} data-testid="button-create-term"><Plus size={16}/> Periode baru</button></div>
    {unauthorized && <div className="notice notice-error" role="alert" data-testid="status-leadership-unauthorized"><CircleAlert size={18}/> Akses ditolak. Sesi ini tidak memiliki izin untuk mengelola susunan pengurus. Tidak ada perubahan yang disimpan.</div>}
    {errorMessage && !unauthorized && <div className="notice notice-error" role="alert" data-testid="status-leadership-error"><CircleAlert size={18}/>{errorMessage}</div>}
    {message && <div className="notice notice-success" role="status" data-testid="status-leadership-success"><Check size={18}/>{message}</div>}
    {query.isLoading ? <div className="leadership-skeleton" role="status" data-testid="status-leadership-loading"><i/><i/><i/></div> : query.error ? <div className="notice notice-error" role="alert"><CircleAlert size={18}/>Data periode belum dapat dimuat. <button type="button" className="text-button" onClick={() => query.refetch()} data-testid="button-retry-leadership">Coba lagi</button></div> : terms.length === 0 ? <div className="leadership-empty" data-testid="empty-leadership"><span className="empty-mark">01</span><div><h3>Belum ada periode kepengurusan</h3><p>Buat periode resmi terlebih dahulu, lalu tambahkan anggotanya.</p></div><button type="button" className="quiet-button" onClick={() => setTermEditor('new')} data-testid="button-empty-create-term">Buat periode</button></div> : <div className="admin-term-list">{terms.map((term) => {
      const members = membersFor(term.id);
      return <article className="admin-term-card" key={term.id} data-testid={`card-admin-term-${term.id}`}>
        <header className="admin-term-heading"><div><span className={`status-badge status-${term.status}`} data-testid={`status-admin-term-${term.id}`}>{leadershipStatusLabel(term.status)}</span><h3>{term.name}</h3><p>{[term.startsOn, term.endsOn].filter(Boolean).join(' — ') || 'Tanggal periode belum diisi'} <span>Urutan {term.sortOrder}</span></p></div><div className="admin-row-actions">
          <button type="button" onClick={() => moveTerm(term, -1)} aria-label={`Naikkan urutan ${term.name}`} data-testid={`button-term-up-${term.id}`}>Naik</button><button type="button" onClick={() => moveTerm(term, 1)} aria-label={`Turunkan urutan ${term.name}`} data-testid={`button-term-down-${term.id}`}>Turun</button>
          <button type="button" onClick={() => setTermEditor(term)} data-testid={`button-edit-term-${term.id}`}>Sunting</button>
          {role === 'super_admin' && term.status !== 'published' && <button type="button" onClick={() => setTermStatus(term, 'published')} data-testid={`button-publish-term-${term.id}`}>Terbitkan</button>}
          {role === 'super_admin' && term.status !== 'archived' && <button type="button" className="archive-action" onClick={() => setTermStatus(term, 'archived')} data-testid={`button-archive-term-${term.id}`}>Arsipkan</button>}
          {term.status === 'archived' && <button type="button" onClick={() => setTermStatus(term, 'draft')} data-testid={`button-restore-term-${term.id}`}>Pulihkan ke konsep</button>}
        </div></header>
        <div className="admin-members-heading"><div><strong>Anggota</strong><span>{members.length} tercatat</span></div><button type="button" className="text-button" onClick={() => setMemberEditor({ member: null, termId: term.id })} data-testid={`button-create-member-${term.id}`}><Plus size={15}/> Tambah anggota</button></div>
        {members.length ? <div className="admin-member-list">{members.map((member) => <div className="admin-member-row" key={member.id} data-testid={`row-leadership-member-${member.id}`}>
          <div className="admin-member-identity">{member.photoUrl && isLeadershipPhotoPublic(member, term) ? <img src={imageUrlForDisplay(member.photoUrl)} alt="" /> : <span>{member.name.slice(0, 1).toUpperCase()}</span>}<div><strong>{member.name}</strong><small>{member.role || 'Jabatan belum diisi'}{member.division ? ` · ${member.division}` : ''}</small></div></div>
          <div className="member-order">Tingkat {member.hierarchyLevel} · Urutan {member.sortOrder}</div><span className={`status-badge status-${member.status}`}>{leadershipStatusLabel(member.status)}</span>
          <div className="admin-row-actions"><button type="button" onClick={() => moveMember(member, -1)} aria-label={`Naikkan urutan ${member.name}`} data-testid={`button-member-up-${member.id}`}>Naik</button><button type="button" onClick={() => moveMember(member, 1)} aria-label={`Turunkan urutan ${member.name}`} data-testid={`button-member-down-${member.id}`}>Turun</button><button type="button" onClick={() => setMemberEditor({ member, termId: term.id })} data-testid={`button-edit-member-${member.id}`}>Sunting</button>
            {role === 'super_admin' && member.status !== 'published' && <button type="button" onClick={() => setMemberStatus(member, 'published')} data-testid={`button-publish-member-${member.id}`}>Terbitkan</button>}
            {role === 'super_admin' && member.status !== 'archived' && <button type="button" className="archive-action" onClick={() => setMemberStatus(member, 'archived')} data-testid={`button-archive-member-${member.id}`}>Arsipkan</button>}
            {member.status === 'archived' && <button type="button" onClick={() => setMemberStatus(member, 'draft')} data-testid={`button-restore-member-${member.id}`}>Pulihkan</button>}</div>
        </div>)}</div> : <p className="admin-no-members">Belum ada anggota pada periode ini.</p>}
      </article>;
    })}</div>}
    {(termEditor !== null || memberEditor !== null) && <div className="dialog-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setTermEditor(null); setMemberEditor(null); } }}>
      {termEditor !== null && <section className="content-dialog leadership-dialog" role="dialog" aria-modal="true" aria-labelledby="leadership-dialog-title"><div className="dialog-heading"><div><span className="eyebrow">{termEditor === 'new' ? 'PERIODE BARU' : 'DATA PERIODE'}</span><h2 id="leadership-dialog-title">{termEditor === 'new' ? 'Buat periode' : 'Sunting periode'}</h2></div><button type="button" className="icon-button" onClick={() => setTermEditor(null)} aria-label="Tutup dialog" data-testid="button-close-term-dialog"><X/></button></div>
        <form onSubmit={submitTerm}><div className="dialog-fields"><label className="span-two">Nama periode<input name="name" required maxLength={180} defaultValue={termEditor === 'new' ? '' : termEditor.name} placeholder="Contoh: Masa kepengurusan" data-testid="input-term-name"/></label><label>Tanggal mulai<input name="startsOn" type="date" defaultValue={termEditor === 'new' ? '' : termEditor.startsOn?.slice(0, 10) || ''} data-testid="input-term-start"/></label><label>Tanggal selesai<input name="endsOn" type="date" defaultValue={termEditor === 'new' ? '' : termEditor.endsOn?.slice(0, 10) || ''} data-testid="input-term-end"/></label><label>Urutan periode<input name="sortOrder" type="number" min="0" required defaultValue={termEditor === 'new' ? terms.length : termEditor.sortOrder} data-testid="input-term-order"/></label></div><div className="dialog-actions"><button type="button" className="quiet-button" onClick={() => setTermEditor(null)} disabled={busy}>Batal</button><button type="submit" className="button button-dark" disabled={busy} data-testid="button-save-term">{busy ? 'Menyimpan...' : 'Simpan periode'}</button></div></form>
      </section>}
      {memberEditor && <section className="content-dialog leadership-dialog" role="dialog" aria-modal="true" aria-labelledby="member-dialog-title"><div className="dialog-heading"><div><span className="eyebrow">{memberEditor.member ? 'DATA ANGGOTA' : 'ANGGOTA BARU'}</span><h2 id="member-dialog-title">{memberEditor.member ? 'Sunting anggota' : 'Tambah anggota'}</h2></div><button type="button" className="icon-button" onClick={() => setMemberEditor(null)} disabled={busy} aria-label="Tutup dialog" data-testid="button-close-member-dialog"><X/></button></div>
        <form onSubmit={submitMember}><div className="dialog-fields"><label className="span-two">Nama lengkap<input name="name" required maxLength={180} defaultValue={memberEditor.member?.name || ''} data-testid="input-member-name"/></label><label>Jabatan<input name="role" maxLength={180} defaultValue={memberEditor.member?.role || ''} data-testid="input-member-role"/></label><label>Divisi<input name="division" maxLength={180} defaultValue={memberEditor.member?.division || ''} data-testid="input-member-division"/></label><label>Hierarki<input name="hierarchyLevel" type="number" min="0" max="100" required defaultValue={memberEditor.member?.hierarchyLevel ?? 0} data-testid="input-member-hierarchy"/></label><label>Urutan anggota<input name="sortOrder" type="number" min="0" required defaultValue={memberEditor.member?.sortOrder ?? membersFor(memberEditor.termId).length} data-testid="input-member-order"/></label><div className="span-two"><ImageUploadField name="photoUrl" label="Foto anggota" value={memberEditor.member?.photoUrl} canUpload={role === 'super_admin' || role === 'editor'} canPreview={isLeadershipPhotoPublic(memberEditor.member, terms.find((term) => term.id === memberEditor.termId))} disabled={createMember.isPending || updateMember.isPending} testId="input-member-photo" onUploadingChange={setPhotoUploading}/></div><label className="span-two">Biografi<textarea name="bio" rows={4} defaultValue={memberEditor.member?.bio || ''} data-testid="input-member-bio"/></label></div><div className="dialog-actions"><button type="button" className="quiet-button" onClick={() => setMemberEditor(null)} disabled={busy}>Batal</button><button type="submit" className="button button-dark" disabled={busy} data-testid="button-save-member">{photoUploading ? 'Mengunggah foto…' : busy ? 'Menyimpan...' : 'Simpan anggota'}</button></div></form>
      </section>}
    </div>}
  </section>;
}

function Stat({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return <div className="stat-card"><span>{icon}</span><p>{label}</p><strong>{value}</strong></div>;
}

function ContactInbox() {
  const inquiries = useGetAdminContactSubmissions();
  return <section className="admin-content inbox-section">
    <div className="admin-section-title"><div><span className="eyebrow">KOLABORASI</span><h2>Pesan masuk</h2></div></div>
    {inquiries.isLoading ? <PageState loading/> : inquiries.error ? <PageState error={inquiries.error}/> : Array.isArray(inquiries.data) && inquiries.data.length ? <div className="inbox-list">{inquiries.data.map((message) => <article className="inbox-message" key={message.id}><div className="inbox-heading"><div><strong>{message.name}</strong><a href={`mailto:${message.email}`}>{message.email}</a></div><time>{new Date(message.createdAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}</time></div>{message.organization && <span className="inbox-organization">{message.organization}</span>}<p>{message.message}</p></article>)}</div> : <div className="notice">Belum ada pesan kolaborasi yang masuk.</div>}
  </section>;
}

function ContentDialog({ item, role, busy, uploading, onUploadingChange, onClose, onSubmit }: { item: ContentItem | null; role?: AdminRole; busy: boolean; uploading: boolean; onUploadingChange: (uploading: boolean) => void; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const editorSubmittingPublished = role === 'editor' && item?.status === 'published';
  return <div className="dialog-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && !uploading) onClose(); }}>
    <section className="content-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="dialog-heading"><div><span className="eyebrow">{item ? 'SUNTING KONTEN' : 'KONTEN BARU'}</span><h2 id="dialog-title">{item ? 'Perbarui konten' : 'Buat konsep konten'}</h2></div><button type="button" className="icon-button" aria-label="Tutup dialog" onClick={onClose} disabled={busy || uploading}><X/></button></div>
      <form onSubmit={onSubmit}>
        <div className="dialog-fields">
          <label>Jenis konten<select name="type" defaultValue={item?.type || 'article'} disabled={Boolean(item)}><option value="article">Berita</option><option value="activity">Aktivitas</option><option value="program">Program</option><option value="page">Halaman</option><option value="person">Profil pengurus</option><option value="partner">Mitra</option><option value="album">Album galeri</option></select></label>
          <label>Judul<input name="title" required minLength={3} maxLength={180} defaultValue={item?.title || ''}/></label>
          <label>Slug<input name="slug" minLength={3} maxLength={180} defaultValue={item?.slug || ''} placeholder="Dibuat otomatis dari judul bila kosong"/></label>
          <label>Kategori<input name="category" maxLength={100} defaultValue={item?.category || ''}/></label>
          <label className="span-two">Ringkasan<textarea name="excerpt" maxLength={400} rows={3} defaultValue={item?.excerpt || ''}/></label>
          <label className="span-two">Isi konten<textarea name="body" rows={6} defaultValue={item?.body || ''}/></label>
          <div className="span-two"><ImageUploadField name="imageUrl" label="Gambar konten" value={item?.imageUrl} canUpload={role === 'super_admin' || role === 'editor'} canPreview={item?.status === 'published'} disabled={busy} testId="input-content-image" onUploadingChange={onUploadingChange}/></div>
          {item && role !== 'publisher' && (role === 'super_admin' || (role === 'editor' && item.status !== 'archived')) && <label>Status<select name="status" defaultValue={editorSubmittingPublished ? 'review' : item.status}><option value="draft">Konsep</option><option value="review">Dalam tinjauan</option>{role === 'super_admin' && <><option value="published">Terbit</option><option value="archived">Diarsipkan</option></>}</select></label>}
          {editorSubmittingPublished && <p className="editor-submit-warning" role="note">Konten yang sedang terbit akan ditarik sementara dari situs saat Anda mengirim perubahan untuk ditinjau.</p>}
        </div>
        <div className="dialog-actions"><button type="button" className="quiet-button" onClick={onClose} disabled={uploading}>Batal</button><button type="submit" className="button button-dark" disabled={busy || uploading} data-testid="button-save-content">{uploading ? 'Mengunggah gambar…' : busy ? 'Menyimpan...' : item ? 'Simpan perubahan' : 'Simpan sebagai konsep'}</button></div>
      </form>
    </section>
  </div>;
}

function statusLabel(status: ContentStatus) {
  return ({ draft: 'Konsep', review: 'Dalam tinjauan', published: 'Terbit', archived: 'Diarsipkan' })[status];
}

function SignInPage() {
  return <div className="sign-in-page"><div className="signin-brand"><Link href="/" className="brand"><img src={`${basePath}/gekrafs-aceh.png`} alt="Logo GEKRAFS Aceh"/><span><strong>GEKRAFS</strong><small>ACEH</small></span></Link><p>Ruang pengelola konten<br/>GEKRAFS Aceh</p></div><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl="" forceRedirectUrl={`${basePath}/admin`} /></div>;
}

function SignUpPage() {
  const invitationTicket = new URLSearchParams(window.location.search).has('__clerk_ticket');
  if (!invitationTicket) {
    return <div className="auth-loading"><div className="sign-in-notice"><strong>Akun hanya dapat diaktifkan melalui undangan resmi.</strong><Link href="/sign-in">Kembali ke halaman masuk</Link></div></div>;
  }
  return <div className="sign-in-page"><div className="signin-brand"><Link href="/" className="brand"><img src={`${basePath}/gekrafs-aceh.png`} alt="Logo GEKRAFS Aceh"/><span><strong>GEKRAFS</strong><small>ACEH</small></span></Link><p>Aktivasi akun pengelola<br/>GEKRAFS Aceh</p></div><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></div>;
}

function RouteTree() {
  return <ErrorBoundary resetKey={window.location.pathname}><Switch>
    <Route path="/" component={HomePage}/>
    <Route path="/admin" component={() => <AdminGate><AdminPage/></AdminGate>}/>
    <Route path="/admin/galeri" component={() => <AdminGate><AdminGalleryPage/></AdminGate>}/>
    <Route path="/sign-in/*?" component={SignInPage}/>
    <Route path="/sign-up/*?" component={SignUpPage}/>
    <Route component={NotFound}/>
  </Switch></ErrorBoundary>;
}

function AuthTokenBridge() {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  useEffect(() => {
    const getter = () => getTokenRef.current();
    setAuthTokenGetter(getter);
    setUploadAuthTokenGetter(getter);
    return () => {
      setAuthTokenGetter(null);
      setUploadAuthTokenGetter(null);
    };
  }, []);
  return null;
}

function ClerkRouter() {
  const [, setLocation] = useLocation();
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={appearance} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={cmsLocalization} routerPush={(to) => setLocation(to.startsWith(basePath) ? to.slice(basePath.length) || '/' : to)} routerReplace={(to) => setLocation(to.startsWith(basePath) ? to.slice(basePath.length) || '/' : to, { replace: true })}>
    <AuthTokenBridge/>
    <QueryClientProvider client={queryClient}><TooltipProvider><RouteTree/><Toaster/></TooltipProvider></QueryClientProvider>
  </ClerkProvider>;
}

export default function App() {
  return <WouterRouter base={basePath}><ClerkRouter/></WouterRouter>;
}
