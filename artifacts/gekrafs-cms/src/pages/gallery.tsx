import { useMemo, useState, type FormEvent, type ChangeEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useUpload } from '@workspace/object-storage-web';
import {
  getGetAdminAlbumsQueryKey, getGetAdminAlbumQueryKey, getGetAdminMediaQueryKey,
  getGetPublicAlbumQueryKey, getGetPublicContentQueryKey, useCreateAdminAlbum,
  useCreateAdminMedia, useDeleteAdminMedia, useGetAdminAlbum, useGetAdminAlbums,
  useGetAdminDashboard, useGetAdminMedia, useGetPublicAlbum, useGetPublicContent, useReplaceAdminMediaFile,
  useUpdateAdminAlbum, useUpdateAdminAlbumPhotos, useUpdateAdminMedia,
} from '@workspace/api-client-react';
import type { AdminAlbum, AdminMediaItem, ContentItem } from '@workspace/api-client-react';
import {
  ArrowLeft, ArrowRight, Check, CircleAlert, ImagePlus, Images,
  Pencil, RefreshCw, Search, ShieldCheck, UploadCloud, X,
} from 'lucide-react';

const appBase = import.meta.env.BASE_URL.replace(/\/$/, '');
const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const maxBytes = 10 * 1024 * 1024;
const galleryImageUrl = (url: string | null | undefined) => url ? (url.startsWith('/api/') ? url : url.startsWith('/') ? `${appBase}${url}` : url) : '';
const galleryImageSrcSet = (srcSet: string | null | undefined) =>
  srcSet?.split(',').map((entry) => {
    const [url, descriptor] = entry.trim().split(/\s+/, 2);
    return `${galleryImageUrl(url)} ${descriptor}`;
  }).join(', ');
const responsiveSrcSet = (small: string | null | undefined, large: string | null | undefined) =>
  small && large ? `${galleryImageUrl(small)} 480w, ${galleryImageUrl(large)} 1280w` : undefined;
const slugify = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const errorText = (error: unknown, fallback: string) => {
  const candidate = error as { message?: string; error?: string } | null;
  return candidate?.message || candidate?.error || fallback;
};
const statusName = (status: string) => ({ draft: 'Konsep', review: 'Dalam tinjauan', published: 'Terbit', archived: 'Diarsipkan' }[status] || status);

function PublicFrame({ children }: { children: ReactNode }) {
  return <div className="gallery-public">
    <header className="gallery-public-nav">
      <Link href="/" className="gallery-brand"><img src={`${appBase}/gekrafs-aceh.png`} alt=""/><span>GEKRAFS <small>ACEH</small></span></Link>
      <nav aria-label="Navigasi galeri"><Link href="/">Beranda</Link><Link href="/aktivitas">Aktivitas</Link><Link href="/galeri" className="current">Galeri</Link></nav>
      <span className="gallery-official"><ShieldCheck size={15}/> Dokumentasi resmi</span>
    </header>
    {children}
    <footer className="gallery-public-footer"><span>GEKRAFS Aceh · Ruang bersama ekonomi kreatif</span><Link href="/">Kembali ke beranda <ArrowRight size={14}/></Link></footer>
  </div>;
}

function GallerySkeleton() {
  return <div className="gallery-skeleton-grid" aria-label="Memuat galeri">{[0, 1, 2, 3].map((n) => <div className="gallery-skeleton-card" key={n}><i/><b/><span/></div>)}</div>;
}

export function PublicGalleryPage() {
  const albums = useGetPublicContent({ type: 'album' });
  const items = albums.data || [];
  return <PublicFrame>
    <main className="gallery-public-main">
      <div className="gallery-public-hero"><span className="gallery-kicker">ARSIP VISUAL · GEKRAFS ACEH</span><h1>Momen yang<br/><em>menggerakkan.</em></h1><p>Catatan visual dari ruang temu, gagasan, dan karya kreatif yang tumbuh di Aceh.</p><div className="gallery-hero-index"><span>GALERI</span><b>{String(items.length).padStart(2, '0')} ALBUM</b></div></div>
      <section className="gallery-public-section" aria-labelledby="gallery-list-title">
        <div className="gallery-section-head"><div><span className="gallery-kicker">DOKUMENTASI TERPILIH</span><h2 id="gallery-list-title">Cerita dalam bingkai</h2></div><p>Setiap album memuat dokumentasi yang telah diterbitkan melalui pengelolaan resmi.</p></div>
        {albums.isLoading ? <GallerySkeleton/> : albums.error ? <div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Galeri belum dapat dimuat</strong><span>Periksa koneksi, lalu coba kembali.</span></div><button type="button" onClick={() => albums.refetch()}>Coba lagi</button></div> : items.length ? <div className="public-album-grid">{items.map((album, index) => <PublicAlbumCard album={album} index={index} key={album.id}/>)}</div> : <div className="gallery-empty"><Images/><h3>Album segera hadir</h3><p>Dokumentasi kegiatan akan muncul di sini setelah diterbitkan.</p></div>}
      </section>
      <div className="gallery-public-note"><ShieldCheck size={18}/><p>Informasi dan foto pada halaman ini berasal dari album yang telah diterbitkan oleh pengelola GEKRAFS Aceh.</p></div>
    </main>
  </PublicFrame>;
}

function PublicAlbumCard({ album, index }: { album: ContentItem; index: number }) {
  return <Link href={`/galeri/${album.slug}`} className={`public-album-card album-card-${index % 4}`} data-testid={`card-public-album-${album.id}`}>
    <div className="public-album-image">{album.imageUrl ? <img src={galleryImageUrl(album.imageUrl)} srcSet={galleryImageSrcSet(album.imageSrcSet)} sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 33vw" alt="" loading="lazy"/> : <div className="gallery-image-placeholder"><Images/></div>}<span className="album-number">{String(index + 1).padStart(2, '0')}</span><span className="album-open"><ArrowRight size={18}/></span></div>
    <div className="public-album-copy"><span>{album.category || 'Dokumentasi kegiatan'}</span><h3>{album.title}</h3><p>{album.excerpt || 'Lihat rangkaian foto dari kegiatan dan kolaborasi kreatif.'}</p><small>{album.publishedAt ? new Date(album.publishedAt).toLocaleDateString('id-ID', { dateStyle: 'long' }) : 'Album terbit'}</small></div>
  </Link>;
}

export function PublicAlbumDetailPage() {
  const [location] = useLocation();
  const slug = location.split('/').filter(Boolean).at(-1) || '';
  const albumQuery = useGetPublicAlbum(slug, { query: { enabled: Boolean(slug), queryKey: getGetPublicAlbumQueryKey(slug) } });
  const album = albumQuery.data?.album;
  return <PublicFrame><main className="gallery-detail-main">
    <Link href="/galeri" className="gallery-back"><ArrowLeft size={16}/> Kembali ke galeri</Link>
    {albumQuery.isLoading ? <div className="gallery-detail-loading"><i/><i/><i/></div> : albumQuery.error ? <div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Album belum dapat dimuat</strong><span>Album mungkin tidak tersedia atau koneksi sedang bermasalah.</span></div><button type="button" onClick={() => albumQuery.refetch()}>Coba lagi</button></div> : album ? <>
      <header className="gallery-detail-heading"><span className="gallery-kicker">{album.category || 'DOKUMENTASI GEKRAFS ACEH'}</span><h1>{album.title}</h1><p>{album.excerpt}</p><span className="gallery-detail-date">{album.publishedAt ? new Date(album.publishedAt).toLocaleDateString('id-ID', { dateStyle: 'long' }) : 'Dokumentasi terbit'}</span></header>
      {album.imageUrl && <div className="gallery-detail-cover"><img src={galleryImageUrl(album.imageUrl)} srcSet={galleryImageSrcSet(album.imageSrcSet)} sizes="(max-width: 760px) 100vw, 1100px" alt="" fetchPriority="high"/></div>}
      {album.body && <div className="gallery-detail-body">{album.body.split(/\n+/).filter(Boolean).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</div>}
        {albumQuery.data?.photos.length ? <section className="public-photo-grid" aria-label="Foto dalam album">{albumQuery.data.photos.map((photo, index) => <figure key={photo.id} className={`public-photo photo-${index % 5}`}><img src={galleryImageUrl(photo.imageUrl)} srcSet={galleryImageSrcSet(photo.imageSrcSet)} sizes="(max-width: 640px) 50vw, (max-width: 1000px) 33vw, 25vw" alt={photo.altText || ''} loading="lazy"/>{photo.caption && <figcaption>{photo.caption}</figcaption>}</figure>)}</section> : <div className="gallery-empty"><Images/><h3>Belum ada foto</h3><p>Foto untuk album ini belum tersedia.</p></div>}
    </> : <div className="gallery-empty"><Images/><h3>Album tidak ditemukan</h3><p>Album ini tidak tersedia untuk publik.</p><Link href="/galeri">Lihat album lainnya</Link></div>}
  </main></PublicFrame>;
}

export function AdminGalleryPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'albums' | 'media'>('albums');
  const [selectedAlbum, setSelectedAlbum] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const dashboard = useGetAdminDashboard();
  const role = dashboard.data?.role;
  const canEdit = role === 'editor' || role === 'super_admin';
  const params = useMemo(() => search.trim() ? { search: search.trim() } : undefined, [search]);
  const mediaQuery = useGetAdminMedia(params, { query: { enabled: canEdit, queryKey: getGetAdminMediaQueryKey(params) } });
  const albumsQuery = useGetAdminAlbums({ query: { enabled: canEdit, queryKey: getGetAdminAlbumsQueryKey() } });
  const selectedQuery = useGetAdminAlbum(selectedAlbum || 0, { query: { enabled: canEdit && selectedAlbum !== null, queryKey: getGetAdminAlbumQueryKey(selectedAlbum || 0) } });
  const createMedia = useCreateAdminMedia();
  const updateMedia = useUpdateAdminMedia();
  const replaceMedia = useReplaceAdminMediaFile();
  const deleteMedia = useDeleteAdminMedia();
  const createAlbum = useCreateAdminAlbum();
  const updateAlbum = useUpdateAdminAlbum();
  const arrangePhotos = useUpdateAdminAlbumPhotos();
  const uploader = useUpload({ basePath: '/api/storage' });
  const invalidateLibrary = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetAdminMediaQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetAdminAlbumsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetPublicContentQueryKey({ type: 'album' }) }),
  ]);
  const handleUpload = async (event: ChangeEvent<HTMLInputElement>, replacement?: AdminMediaItem) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(''); setMessage('');
    if (!allowedTypes.includes(file.type)) { setError('Format tidak didukung. Pilih JPEG, PNG, WebP, atau GIF.'); return; }
    if (file.size < 1 || file.size > maxBytes) { setError('Ukuran berkas harus kurang dari atau sama dengan 10 MiB.'); return; }
    const altText = replacement?.altText || window.prompt('Tuliskan teks alternatif untuk foto ini:', '') || '';
    if (!replacement && !altText.trim()) { setError('Teks alternatif wajib diisi agar foto dapat diakses.'); return; }
    const caption = replacement ? replacement.caption : window.prompt('Keterangan foto (opsional):', '') || '';
    let result;
    try {
      result = await uploader.uploadFile(file);
    } catch (uploadFailure) {
      setError(uploadFailure instanceof Error && uploadFailure.message ? uploadFailure.message : 'Unggahan gagal. Silakan coba kembali.');
      return;
    }
    const input = { objectPath: result.objectPath, originalName: result.metadata.name, contentType: result.metadata.contentType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', sizeBytes: result.metadata.size };
    if (replacement) {
      replaceMedia.mutate({ id: replacement.id, data: input }, { onSuccess: async () => { await invalidateLibrary(); setMessage('Berkas foto berhasil diganti.'); }, onError: (e) => setError(errorText(e, 'Berkas foto gagal diganti.')) });
    } else {
      createMedia.mutate({ data: { ...input, altText: altText.trim(), caption: caption?.trim() || null } }, { onSuccess: async () => { await invalidateLibrary(); setMessage('Foto berhasil diunggah dan informasinya tersimpan.'); }, onError: (e) => setError(errorText(e, 'Foto terunggah, tetapi metadata gagal disimpan.')) });
    }
  };
  const editMediaText = (item: AdminMediaItem) => {
    const altText = window.prompt('Teks alternatif foto', item.altText);
    if (altText === null) return;
    const caption = window.prompt('Keterangan foto (opsional)', item.caption || '');
    if (caption === null) return;
    updateMedia.mutate({ id: item.id, data: { altText, caption: caption || null } }, { onSuccess: async () => { await invalidateLibrary(); setMessage('Keterangan foto berhasil disimpan.'); }, onError: (e) => setError(errorText(e, 'Keterangan foto gagal disimpan.')) });
  };
  const removeMedia = (item: AdminMediaItem) => {
    if (!window.confirm(`Hapus “${item.originalName}” dari pustaka?`)) return;
    deleteMedia.mutate({ id: item.id }, { onSuccess: async () => { await invalidateLibrary(); setMessage('Foto berhasil dihapus.'); }, onError: (e) => setError(errorText(e, 'Foto gagal dihapus.')) });
  };
  if (dashboard.isLoading) return <div className="gallery-admin-wrap"><div className="gallery-admin-loading"><i/><i/><i/></div></div>;
  if (dashboard.error) return <div className="gallery-admin-wrap"><div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Ruang galeri tidak dapat dibuka</strong><span>{errorText(dashboard.error, 'Periksa sesi dan coba kembali.')}</span></div><button type="button" onClick={() => dashboard.refetch()}>Coba lagi</button></div></div>;
  if (!canEdit) return <div className="gallery-admin-wrap"><div className="gallery-role-denied"><ShieldCheck/><span className="gallery-kicker">AKSES TERBATAS</span><h1>Pengelolaan galeri</h1><p>Media dan album dikelola oleh Editor dan Super Admin. Peran Publisher tetap dapat mengubah status publikasi melalui CMS.</p><Link href="/admin">Kembali ke CMS</Link></div></div>;
  const albums = albumsQuery.data?.albums || [];
  const media = mediaQuery.data?.items || [];
  return <div className="gallery-admin-wrap">
     <header className="gallery-admin-head"><div><Link href="/admin" className="gallery-admin-back"><ArrowLeft size={15}/> CMS GEKRAFS ACEH</Link><span className="gallery-kicker">PENGELOLAAN DOKUMENTASI</span><h1>Ruang galeri</h1><p>Atur pustaka foto dan susun album kegiatan yang terverifikasi.</p></div><a className="gallery-public-link" href="/galeri" target="_blank" rel="noreferrer">Lihat galeri publik <ArrowRight size={15}/></a></header>
    <div className="gallery-admin-toolbar"><div className="gallery-tabs" role="tablist" aria-label="Bagian pengelolaan galeri"><button type="button" role="tab" aria-selected={activeTab === 'albums'} onClick={() => setActiveTab('albums')}><Images size={16}/> Album <b>{albums.length}</b></button><button type="button" role="tab" aria-selected={activeTab === 'media'} onClick={() => setActiveTab('media')}><ImagePlus size={16}/> Pustaka foto <b>{media.length}</b></button></div><label className="gallery-search"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari foto atau berkas..." aria-label="Cari foto"/></label></div>
    {error && <div className="gallery-feedback is-error" role="alert"><CircleAlert size={17}/>{error}<button type="button" aria-label="Tutup pesan" onClick={() => setError('')}><X size={15}/></button></div>}
    {message && <div className="gallery-feedback is-success" role="status"><Check size={17}/>{message}<button type="button" aria-label="Tutup pesan" onClick={() => setMessage('')}><X size={15}/></button></div>}
    {activeTab === 'albums' ? <section className="gallery-admin-section"><div className="gallery-admin-section-head"><div><span className="gallery-kicker">ALBUM KEGIATAN</span><h2>Album & susunan foto</h2><p>Foto publik hanya ditampilkan dari album berstatus terbit.</p></div><button type="button" className="gallery-primary-btn" onClick={() => setFormOpen(true)}>Buat album <ArrowRight size={15}/></button></div>
      {albumsQuery.isLoading ? <GallerySkeleton/> : albumsQuery.error ? <div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Album belum dapat dimuat</strong><span>Data tidak berubah. Muat ulang untuk mencoba lagi.</span></div><button type="button" onClick={() => albumsQuery.refetch()}>Coba lagi</button></div> : albums.length ? <div className="admin-album-grid">{albums.map((album) => <AdminAlbumCard album={album} active={selectedAlbum === album.id} onSelect={() => setSelectedAlbum(selectedAlbum === album.id ? null : album.id)} key={album.id}/>)}</div> : <div className="gallery-empty"><Images/><h3>Belum ada album</h3><p>Buat album untuk mengelompokkan dokumentasi kegiatan.</p><button type="button" onClick={() => setFormOpen(true)}>Buat album pertama</button></div>}
       {selectedAlbum !== null && <AlbumEditor key={selectedAlbum} album={selectedQuery.data} isLoading={selectedQuery.isLoading} error={selectedQuery.error} media={media} onClose={() => setSelectedAlbum(null)} onSave={(data) => { updateAlbum.mutate({ id: selectedAlbum, data }, { onSuccess: async () => { await invalidateLibrary(); setMessage('Informasi album berhasil disimpan.'); }, onError: (e) => setError(errorText(e, 'Album gagal diperbarui.')) }); }} onArrange={(data) => { arrangePhotos.mutate({ id: selectedAlbum, data }, { onSuccess: async () => { await Promise.all([invalidateLibrary(), queryClient.invalidateQueries({ queryKey: getGetAdminAlbumQueryKey(selectedAlbum) })]); setMessage('Susunan foto berhasil disimpan.'); }, onError: (e) => setError(errorText(e, 'Susunan foto gagal disimpan.')) }); }} busy={updateAlbum.isPending || arrangePhotos.isPending}/>}
    </section> : <MediaLibrary media={media} loading={mediaQuery.isLoading} queryError={mediaQuery.error} onUpload={handleUpload} onEdit={editMediaText} onReplace={(item) => document.getElementById(`replace-media-${item.id}`)?.click()} onDelete={removeMedia} uploading={uploader.isUploading || createMedia.isPending || replaceMedia.isPending} progress={uploader.progress} onRetry={() => mediaQuery.refetch()} onRefresh={() => mediaQuery.refetch()}/>}
    {formOpen && <AlbumCreateDialog busy={createAlbum.isPending} onClose={() => setFormOpen(false)} onSubmit={(data) => createAlbum.mutate({ data }, { onSuccess: async (album) => { await invalidateLibrary(); setFormOpen(false); setSelectedAlbum(album.id); setMessage('Album berhasil dibuat. Tambahkan foto untuk melengkapinya.'); }, onError: (e) => setError(errorText(e, 'Album gagal dibuat.')) })}/>}
  </div>;
}

function AdminAlbumCard({ album, active, onSelect }: { album: AdminAlbum; active: boolean; onSelect: () => void }) {
  return <button type="button" onClick={onSelect} className={`admin-album-card ${active ? 'is-selected' : ''}`} data-testid={`card-admin-album-${album.id}`}>
    <div className="admin-album-cover">{album.coverImageUrl ? <img src={galleryImageUrl(album.coverImageUrl)} srcSet={galleryImageSrcSet(album.coverImageSrcSet)} sizes="(max-width: 760px) 100vw, 33vw" alt="" loading="lazy"/> : <div className="gallery-image-placeholder"><Images/></div>}<span className={`gallery-status status-${album.status}`}>{statusName(album.status)}</span></div>
    <div className="admin-album-card-copy"><span>{album.category || 'Tanpa kategori'}</span><h3>{album.title}</h3><p>{album.photoCount} foto <i/> /{album.slug}</p><small><Pencil size={13}/> Atur album</small></div>
  </button>;
}

function MediaLibrary({ media, loading, queryError, onUpload, onEdit, onReplace, onDelete, uploading, progress, onRetry, onRefresh }: { media: AdminMediaItem[]; loading: boolean; queryError: unknown; onUpload: (event: ChangeEvent<HTMLInputElement>, replacement?: AdminMediaItem) => void; onEdit: (item: AdminMediaItem) => void; onReplace: (item: AdminMediaItem) => void; onDelete: (item: AdminMediaItem) => void; uploading: boolean; progress: number; onRetry: () => void; onRefresh: () => void }) {
  return <section className="gallery-admin-section"><div className="gallery-admin-section-head"><div><span className="gallery-kicker">PUSTAKA MEDIA</span><h2>Foto tersimpan</h2><p>Format JPEG, PNG, WebP, GIF · Maksimal 10 MiB per foto.</p></div><div className="gallery-media-actions"><button type="button" className="gallery-secondary-btn" onClick={onRefresh}><RefreshCw size={15}/> Muat ulang</button><label className={`gallery-primary-btn upload-control ${uploading ? 'is-disabled' : ''}`}><UploadCloud size={16}/>{uploading ? 'Mengunggah…' : 'Unggah foto'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploading} onChange={(event) => onUpload(event)} aria-label="Pilih foto untuk diunggah"/></label></div></div>
    {uploading && <div className="upload-progress" role="status"><span><i style={{ transform: `scaleX(${Math.max(progress, 6) / 100})` }}/></span><small>{progress >= 100 ? 'Menyimpan informasi foto…' : `Mengunggah foto · ${progress}%`}</small></div>}
      {loading ? <GallerySkeleton/> : queryError ? <div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Pustaka foto belum dapat dimuat</strong><span>Silakan coba kembali.</span></div><button type="button" onClick={onRetry}>Coba lagi</button></div> : media.length ? <div className="media-library-grid">{media.map((item) => <article className="media-library-card" key={item.id} data-testid={`card-media-${item.id}`}><img src={galleryImageUrl(item.previewUrl)} srcSet={responsiveSrcSet(item.previewUrl, item.largePreviewUrl)} sizes="(max-width: 640px) 50vw, (max-width: 1000px) 33vw, 25vw" alt={item.altText || ''} loading="lazy"/><div className="media-card-info"><strong title={item.originalName}>{item.originalName}</strong><span>{item.altText || 'Teks alternatif belum diisi'}</span>{item.caption && <small>{item.caption}</small>}<div className="media-card-actions"><button type="button" onClick={() => onEdit(item)}>Sunting keterangan</button><a href={galleryImageUrl(item.imageUrl)} target="_blank" rel="noreferrer">Buka asli</a><button type="button" onClick={() => onReplace(item)}>Ganti berkas</button><button type="button" className="danger-text" onClick={() => onDelete(item)}>Hapus</button></div><input id={`replace-media-${item.id}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => onUpload(event, item)} aria-label={`Pilih pengganti untuk ${item.originalName}`}/></div></article>)}</div> : <div className="gallery-empty"><ImagePlus/><h3>Pustaka foto masih kosong</h3><p>Unggah dokumentasi kegiatan. Tambahkan teks alternatif yang menjelaskan isi foto.</p><label className="gallery-primary-btn upload-control"><UploadCloud size={16}/> Pilih foto<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => onUpload(event)} aria-label="Pilih foto untuk diunggah"/></label></div>}
  </section>;
}

function AlbumCreateDialog({ busy, onClose, onSubmit }: { busy: boolean; onClose: () => void; onSubmit: (data: { title: string; slug: string; excerpt: string | null; body: string | null; category: string | null }) => void }) {
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSubmit({ title: title.trim(), slug: (slug || slugify(title)).trim(), excerpt: String(form.get('excerpt') || '').trim() || null, body: String(form.get('body') || '').trim() || null, category: String(form.get('category') || '').trim() || null });
  };
  return <div className="gallery-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="gallery-modal" role="dialog" aria-modal="true" aria-labelledby="album-create-title"><header><span className="gallery-kicker">ALBUM BARU</span><button type="button" aria-label="Tutup" onClick={onClose}><X/></button></header><h2 id="album-create-title">Mulai sebuah cerita.</h2><p>Album baru dibuat sebagai konsep. Status publikasi tetap dikelola melalui CMS.</p><form onSubmit={submit}><label>Nama album<input required minLength={3} maxLength={180} value={title} onChange={(event) => { setTitle(event.target.value); if (!slugEdited) setSlug(slugify(event.target.value)); }} placeholder="Contoh: Temu Kreatif Aceh 2025"/></label><label>Alamat album<input required minLength={3} maxLength={180} value={slug} onChange={(event) => { setSlugEdited(true); setSlug(slugify(event.target.value)); }}/><small>/galeri/{slug || 'nama-album'}</small></label><label>Kategori<input name="category" maxLength={100} placeholder="Kolaborasi, lokakarya, pameran..."/></label><label>Ringkasan<textarea name="excerpt" maxLength={400} rows={3} placeholder="Gambaran singkat kegiatan."/></label><label>Catatan album<textarea name="body" rows={4} placeholder="Informasi pendukung untuk pengunjung."/></label><div className="gallery-modal-actions"><button type="button" className="gallery-secondary-btn" onClick={onClose}>Batal</button><button type="submit" className="gallery-primary-btn" disabled={busy}>{busy ? 'Membuat…' : 'Buat album'}</button></div></form></section></div>;
}

function AlbumEditor({ album, isLoading, error, media, onClose, onSave, onArrange, busy }: { album?: AdminAlbum; isLoading: boolean; error: unknown; media: AdminMediaItem[]; onClose: () => void; onSave: (data: { title: string; slug: string; excerpt: string | null; body: string | null; category: string | null }) => void; onArrange: (data: { mediaIds: number[]; coverMediaId: number | null }) => void; busy: boolean }) {
  const [selectedIds, setSelectedIds] = useState<number[] | null>(null);
  const [coverId, setCoverId] = useState<number | null>(null);
  if (isLoading) return <div className="album-editor-loading"><i/><i/></div>;
  if (error || !album) return <div className="gallery-state gallery-error" role="alert"><CircleAlert/><div><strong>Album tidak dapat dibuka</strong><span>Data album belum berhasil dimuat.</span></div><button type="button" onClick={onClose}>Tutup</button></div>;
  const photos = album.photos || [];
  const ids = selectedIds ?? photos.map((photo) => photo.media.id);
  const selected = ids.map((id) => media.find((item) => item.id === id) || photos.find((photo) => photo.media.id === id)?.media).filter((item): item is AdminMediaItem => Boolean(item));
  const currentCover = coverId ?? album.coverMediaId;
  const toggle = (id: number) => setSelectedIds((previous) => {
    const current = previous ?? photos.map((photo) => photo.media.id);
    return current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
  });
  const move = (id: number, step: number) => {
    const current = [...ids];
    const position = current.indexOf(id);
    const target = position + step;
    if (position < 0 || target < 0 || target >= current.length) return;
    [current[position], current[target]] = [current[target], current[position]];
    setSelectedIds(current);
  };
  const saveInfo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({ title: String(form.get('title') || '').trim(), slug: String(form.get('slug') || '').trim(), excerpt: String(form.get('excerpt') || '').trim() || null, body: String(form.get('body') || '').trim() || null, category: String(form.get('category') || '').trim() || null });
  };
  return <section className="album-editor" aria-label={`Pengaturan album ${album.title}`}><div className="album-editor-head"><div><span className="gallery-kicker">PENGATURAN ALBUM</span><h3>{album.title}</h3><span className={`gallery-status status-${album.status}`}>{statusName(album.status)}</span></div><button type="button" className="icon-close" aria-label="Tutup pengaturan album" onClick={onClose}><X/></button></div>
    <form className="album-edit-form" onSubmit={saveInfo}><label>Judul<input name="title" required minLength={3} maxLength={180} defaultValue={album.title}/></label><label>Slug<input name="slug" required minLength={3} maxLength={180} defaultValue={album.slug}/></label><label>Kategori<input name="category" maxLength={100} defaultValue={album.category || ''}/></label><label className="wide-field">Ringkasan<textarea name="excerpt" maxLength={400} rows={2} defaultValue={album.excerpt || ''}/></label><label className="wide-field">Catatan album<textarea name="body" rows={3} defaultValue={album.body || ''}/></label><button type="submit" className="gallery-secondary-btn" disabled={busy}>Simpan informasi album</button></form>
    <div className="album-photo-control"><div className="album-photo-control-head"><div><h4>Foto di dalam album</h4><p>Pilih foto dari pustaka, susun urutannya, lalu tentukan foto sampul.</p></div><button type="button" className="gallery-primary-btn" disabled={busy} onClick={() => onArrange({ mediaIds: ids, coverMediaId: currentCover && ids.includes(currentCover) ? currentCover : null })}>{busy ? 'Menyimpan…' : 'Simpan susunan'}</button></div>
       {media.length ? <div className="album-picker-grid">{media.map((item) => { const chosen = ids.includes(item.id); const position = ids.indexOf(item.id); return <article className={`album-picker-item ${chosen ? 'is-picked' : ''}`} key={item.id}><button type="button" className="album-picker-image" onClick={() => toggle(item.id)} aria-pressed={chosen} aria-label={`${chosen ? 'Keluarkan' : 'Tambahkan'} ${item.altText || item.originalName}`}><img src={galleryImageUrl(item.previewUrl)} srcSet={responsiveSrcSet(item.previewUrl, item.largePreviewUrl)} sizes="(max-width: 640px) 50vw, 220px" alt={item.altText || ''} loading="lazy"/><span>{chosen ? <Check size={15}/> : '+'}</span></button><strong>{item.altText || item.originalName}</strong>{chosen && <div className="album-picker-actions"><button type="button" onClick={() => setCoverId(item.id)} aria-pressed={currentCover === item.id}>{currentCover === item.id ? 'Sampul' : 'Jadikan sampul'}</button><button type="button" aria-label="Geser ke atas" disabled={position <= 0} onClick={() => move(item.id, -1)}>↑</button><button type="button" aria-label="Geser ke bawah" disabled={position === ids.length - 1} onClick={() => move(item.id, 1)}>↓</button></div>}</article>; })}</div> : <div className="gallery-empty compact-empty"><ImagePlus/><h3>Belum ada foto di pustaka</h3><p>Unggah foto melalui tab Pustaka foto, lalu kembali untuk memilihnya.</p></div>}
    </div>
    <div className="album-editor-foot"><span>{selected.length} foto dipilih · {currentCover && ids.includes(currentCover) ? 'Sampul dipilih' : 'Sampul belum dipilih'}</span><button type="button" className="gallery-secondary-btn" onClick={() => onArrange({ mediaIds: ids, coverMediaId: currentCover && ids.includes(currentCover) ? currentCover : null })} disabled={busy}>Simpan susunan foto</button></div>
  </section>;
}
