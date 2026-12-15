// Development-only preview; serve repository root on loopback HTTP.
import {loadCourse} from './course-loader.mjs';
import {mountShell} from './shell.mjs';
import {createStudyStore} from './study-store.mjs';
import {renderStudyPanel} from './study-panel.mjs';
import {renderPdfPanel} from '../media/pdf-panel.mjs';
import {renderAudioPanel} from '../media/audio-panel.mjs';
const root = document.querySelector('#app');
try {
  const id = new URL(location.href).searchParams.get('course');
  if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw Error('شناسهٔ درس نامعتبر یا غایب است.');
  const base = new URL('../../courses/' + id + '/', import.meta.url);
  const course = await loadCourse(async path => {
    const url = new URL(path, base);
    if (!url.href.startsWith(base.href)) throw Error('Path outside course');
    const response = await fetch(url, {redirect:'error'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    return response.json();
  }, id);
  let store = null;
  try { store = createStudyStore(window.localStorage, course.manifest); } catch {}
  let pdf = null, audio = null;
  const mount = () => mountShell(root, course, window, (root, view) => {
    audio?.dispose();
    pdf?.dispose();
    pdf = renderPdfPanel(root, view, course, base);
    audio = renderAudioPanel(root, view, course, base, pdf);
    renderStudyPanel(root, view, store);
  });
  let unmount = mount();
  window.addEventListener('pagehide', () => {audio?.dispose();pdf?.dispose();unmount();});
  window.addEventListener('pageshow', event => {if(event.persisted)unmount=mount();});
} catch (error) {
  root.textContent = 'بارگذاری درس ناموفق بود. ' + error.message;
  root.setAttribute('role','alert');
}
