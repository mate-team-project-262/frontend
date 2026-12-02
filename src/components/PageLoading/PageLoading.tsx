import BrandSpinner from '../BrandSpinner/BrandSpinner.tsx';
import './PageLoading.css';

/**
 * Shown while the code of a page is being downloaded (pages behind lazy() in App.tsx).
 * Usually it takes a moment: the spinner appears only after 300 ms, so a fast load shows
 * the dark background alone and does not blink.
 */
export default function PageLoading() {
  return (
    <div className="page-loading" role="status">
      <BrandSpinner />
      <span className="visually-hidden">Loading the page…</span>
    </div>
  );
}
