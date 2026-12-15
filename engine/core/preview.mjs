// Development preview; start the course-scoped loopback server.
import {loadCourse} from './course-loader.mjs';
import {mountShell,routeFor} from './shell.mjs';
import {createMediaState} from '../media/media-state.mjs';
import {openPdfCanvas} from '../media/pdf-renderer.mjs';
import {readLocalCourse,renderCourseIntake,intakeCourse,renderLocalQuestionReview,renderLocalReferenceEditor} from '../media/course-intake.mjs';
import {createMediaLibrary,renderMediaImport} from '../media/media-library.mjs';
import {createStudyStore} from './study-store.mjs';
import {renderStudyPanel} from './study-panel.mjs';
import {renderPdfPanel} from '../media/pdf-panel.mjs';
import {renderAudioPanel} from '../media/audio-panel.mjs';
import {renderVideoPanel} from '../media/video-panel.mjs';
import {renderResourceDirectory} from './resource-directory.mjs';
import {loadQuestionBank} from '../assessment/question-bank.mjs';
import {renderAssessment} from '../assessment/assessment-panel.mjs';
import {createActivityStore} from './activity-store.mjs';
import {createAttemptStore} from './attempt-store.mjs';
import {renderBackupPanel} from './backup-panel.mjs';
import {renderPersonalPanel} from './personal-panel.mjs';
import {renderCourseTransfer} from './course-transfer.mjs';
import {renderMlReview} from './ml-review-panel.mjs';
import {connectExit} from './exit-panel.mjs';
const root = document.querySelector('#app');
let stopped = false, pdf = null, audio = null, video = null, assessment = null, unmount = () => {};
const abort = new AbortController();
const release = () => {assessment?.dispose();video?.dispose();audio?.dispose();pdf?.dispose();unmount();};
const stop = () => {stopped = true;abort.abort();release();root.textContent = 'مطالعه پایان یافت.';};
connectExit(document.querySelector('#session-controls'),stop);
try {
  const params=new URL(location.href).searchParams,intake=params.get('intake')==='1';
  const id = intake?'local-intake':params.get('course');
  if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw Error('شناسهٔ درس نامعتبر یا غایب است.');
  const base = new URL('../../courses/' + id + '/', import.meta.url);
  const local=intake?intakeCourse():params.get('local')==='1'?await readLocalCourse(window.indexedDB,id):null;
  const readJson = async path => {
    if(local){if(path==='course.json')return local.manifest;if(path===local.manifest.sourceRegistry)return local.sources;if(path==='questions/registry.json')return local.questions;throw Error('Unknown private registry path');}
    const url = new URL(path, base);
    if (!url.href.startsWith(base.href)) throw Error('Path outside course');
    const response = await fetch(url, {redirect:'error',signal:abort.signal});
    if (!response.ok) throw Error('HTTP ' + response.status);
    return response.json();
  };
  const catalog=await fetch('/__uni/catalog',{redirect:'error',signal:abort.signal}).then(r=>r.ok?r.json():{}).catch(()=>({}));
  const course = await loadCourse(readJson, id);
  if(catalog.mlReview===true&&id==='machine-learning'&&!local){course.mlReview=true;course.migrationReport=await readJson('review.json');course.exclusions=await readJson('exclusions.json');}
  if(local&&!intake)course.privateLocal=true;
  const bank = await loadQuestionBank(course,readJson);
  if (stopped) throw Error('Stopped');
  let store = null, activity=null, attempts=null, mediaState=null, library=null, privateStorage=null;
  try { privateStorage=window.localStorage; } catch {}
  try { store = createStudyStore(window.localStorage, course.manifest); } catch {}
  try { activity=createActivityStore(window.localStorage,course.manifest,bank); } catch {}
  try { attempts=createAttemptStore(window.localStorage,course,bank); } catch {}
  try { mediaState=createMediaState(window.localStorage,course);if(!location.hash&&mediaState.lastLesson())history.replaceState(null,'',routeFor(id,mediaState.lastLesson())); } catch {}
  try { library=createMediaLibrary(window.indexedDB,course); } catch {}
  const themeKey='uni:appearance:v1:'+id,themeButton=document.createElement('button');themeButton.type='button';themeButton.textContent='تغییر پوسته';themeButton.setAttribute('aria-pressed','false');
  const applyTheme=value=>{document.documentElement.dataset.theme=value;themeButton.setAttribute('aria-pressed',String(value==='dark'));};
  try{applyTheme(privateStorage?.getItem(themeKey)==='dark'?'dark':'light');}catch{applyTheme('light');}
  themeButton.addEventListener('click',()=>{const value=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme(value);try{privateStorage?.setItem(themeKey,value);}catch{}});document.querySelector('#session-controls').append(themeButton);
  const mount = () => mountShell(root, course, window, (root, view) => {
    assessment?.dispose();
    video?.dispose();
    audio?.dispose();
    pdf?.dispose();
    if(intake){renderCourseIntake(root,view,window,catalog);renderCourseTransfer(root,view,window,null,null,catalog);return;}
    if(view.lesson)try{mediaState?.visit(view.lesson.id);}catch{}
    pdf = renderPdfPanel(root, view, course, base,window,mediaState,library,openPdfCanvas);
    audio = renderAudioPanel(root, view, course, base, pdf,window,mediaState,library);
    video=renderVideoPanel(root,view,course,window,mediaState,library);
    renderResourceDirectory(root,view,course);
    renderMediaImport(root,view,course,library);
    renderCourseIntake(root,view,window,catalog);
    if(local){renderLocalQuestionReview(root,view,local,window);renderLocalReferenceEditor(root,view,local,window);}
    assessment = renderAssessment(root,view,course,bank,base,window,activity,attempts,library,course.privateLocal||course.mlReview?openPdfCanvas:null);
    if(course.mlReview)renderMlReview(root,view,course,bank,privateStorage,activity);
    renderCourseTransfer(root,view,window,course,bank,catalog);
    renderPersonalPanel(root,view,activity);
    renderBackupPanel(root,view,privateStorage,course.manifest,bank);
    if (!view.assessment&&!view.practice) renderStudyPanel(root, view, store);
  });
  unmount = mount();
  window.addEventListener('pagehide', release);
  window.addEventListener('pageshow', event => {if(event.persisted&&!stopped)unmount=mount();});
} catch (error) {
  if (!stopped) {root.textContent = 'بارگذاری درس ناموفق بود. ' + error.message;root.setAttribute('role','alert');}
}
