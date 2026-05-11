/* Sufaraa v9.6.64 - Audience Screen Rebuild
   Clean audience renderer built on the safe v9.6.62/v9.6.63 flow.
   It does not use old audience renderers. It reads gameFlow + teams + stage3Final + stage4Final only. */
(function(){
  'use strict';

  const root = document.getElementById('audienceRoot');
  const connectionLabel = document.getElementById('audienceConnectionLabel');
  const statusLabel = document.getElementById('audienceStatusLabel');
  const fullscreenBtn = document.getElementById('audienceFullscreenBtn');
  const reloadBtn = document.getElementById('audienceReloadBtn');

  const state = {
    connected:false,
    error:'',
    flow:{status:'waiting_players'},
    teams:[],
    stage3:{status:'idle'},
    stage4:{status:'idle'},
    finishedKey:null,
    finishedCountdownStartedAt:0,
    finalGeneralStartedAt:0
  };

  const STAGE_TITLES = {
    1:'المرحلة الأولى',
    2:'المرحلة الثانية',
    3:'المرحلة الثالثة',
    4:'المرحلة الرابعة'
  };
  const STAGE_NAMES = {
    1:'السرعة والدقة',
    2:'مرحلة التحدي',
    3:'بنك الأسئلة',
    4:'اثبتوا بالحق'
  };

  function esc(value){
    return String(value ?? '').replace(/[&<>"']/g, function(ch){
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]);
    });
  }
  function clamp(n,min,max){ return Math.max(min, Math.min(max, Number(n)||0)); }
  function now(){ return Date.now(); }
  function stageFromStatus(status){ return Number(String(status||'').match(/^stage(\d)_/)?.[1] || 0); }
  function phaseFromStatus(status){ return String(status||'waiting_players').split('_').slice(1).join('_'); }
  function teamName(t){ return String(t?.name || t?.teamName || t?.id || 'فريق'); }
  function province(t){ return String(t?.governorate || t?.province || '').trim(); }
  function stageScore(t, n){ return Number((t?.stageScores || {})['stage'+Number(n)] || 0); }
  function totalScore(t){
    const ss = t?.stageScores || {};
    return Number(t?.score ?? ((+ss.stage1||0)+(+ss.stage2||0)+(+ss.stage3||0)+(+ss.stage4||0))) || 0;
  }
  function sortedByStage(n){
    return [...(state.teams||[])].sort((a,b)=>stageScore(b,n)-stageScore(a,n)||totalScore(b)-totalScore(a)||teamName(a).localeCompare(teamName(b),'ar'));
  }
  function sortedGeneral(){
    return [...(state.teams||[])].sort((a,b)=>totalScore(b)-totalScore(a)||teamName(a).localeCompare(teamName(b),'ar'));
  }
  function leftSeconds(endsAtMs){
    const end = Number(endsAtMs || 0);
    return end ? Math.max(0, Math.ceil((end - now())/1000)) : 0;
  }
  function fmt(s){
    s = Math.max(0, Number(s)||0);
    return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
  }
  function statusArabic(status){
    if(status === 'waiting_players') return 'لم تبدأ المسابقة بعد';
    if(status === 'contest_finished') return 'انتهت المسابقة';
    if(status === 'final_results') return 'النتائج النهائية';
    const st = stageFromStatus(status), ph = phaseFromStatus(status);
    if(st){
      const title = STAGE_TITLES[st] || ('المرحلة ' + st);
      if(ph === 'intro') return title + ' — شرح المرحلة';
      if(ph === 'running') return title + ' — قيد اللعب';
      if(ph === 'finished') return title + ' — انتهت';
      return title;
    }
    return String(status || 'غير معروف');
  }
  function updateFooter(){
    if(connectionLabel) connectionLabel.textContent = state.error ? 'خطأ في الاتصال' : (state.connected ? 'متصل بقاعدة البيانات' : 'بانتظار الاتصال');
    if(statusLabel) statusLabel.textContent = 'الحالة: ' + statusArabic(state.flow?.status || 'waiting_players');
  }

  function shell(title, subtitle, body, extraClass){
    return `<section class="aud-screen ${extraClass||''}">
      <div class="aud-title-block">
        <div class="aud-kicker">سفراء المسيح</div>
        <h1>${esc(title)}</h1>
        ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
      </div>
      ${body || ''}
    </section>`;
  }

  function renderWaiting(){
    const teams = [...state.teams].sort((a,b)=>teamName(a).localeCompare(teamName(b),'ar'));
    const teamList = teams.length ? `<div class="aud-wait-teams">${teams.map(t=>`<span>${esc(teamName(t))}${province(t)?` <small>${esc(province(t))}</small>`:''}</span>`).join('')}</div>` : '<div class="aud-muted-box">بانتظار تسجيل الفرق...</div>';
    return `<section class="aud-welcome">
      <img src="logo.png" alt="شعار سفراء المسيح" class="aud-big-logo" />
      <div class="aud-kicker">مسابقة</div>
      <h1>سفراء المسيح</h1>
      <p>لم تبدأ المسابقة بعد</p>
      ${teamList}
    </section>`;
  }

  function rankClass(i){ return i===0?'rank-first':(i===1?'rank-second':(i===2?'rank-third':'')); }
  function rankingCards(list, scoreFn, scoreLabel, showTotal){
    if(!list.length) return '<div class="aud-muted-box">لا توجد فرق مسجلة بعد.</div>';
    const max = Math.max(1, ...list.map(scoreFn));
    return `<div class="aud-rank-list">${list.map((t,i)=>{
      const score = Number(scoreFn(t)||0);
      const pct = clamp(score / max * 100, 4, 100);
      return `<article class="aud-rank-card ${rankClass(i)}" style="--bar:${pct}%">
        <div class="aud-rank-num">${i+1}</div>
        <div class="aud-rank-main">
          <strong>${esc(teamName(t))}</strong>
          ${province(t)?`<span>${esc(province(t))}</span>`:''}
          <i></i>
        </div>
        <div class="aud-rank-score"><b>${score}</b><small>${esc(scoreLabel)}</small>${showTotal?`<em>المجموع ${totalScore(t)}</em>`:''}</div>
      </article>`;
    }).join('')}</div>`;
  }

  function renderStageRanking(stage){
    const title = `ترتيب ${STAGE_TITLES[stage] || ('المرحلة '+stage)}`;
    const subtitle = 'الترتيب حسب نقاط هذه المرحلة فقط';
    const list = sortedByStage(stage);
    return shell(title, subtitle, rankingCards(list, t=>stageScore(t, stage), 'نقاط المرحلة', true), 'aud-live-ranking');
  }

  function renderIntro(stage){
    const body = `<div class="aud-stage-intro-card">
      <div class="aud-stage-number">${stage}</div>
      <h2>${esc(STAGE_NAMES[stage] || '')}</h2>
      <p>بانتظار أمر الميسر لبدء المرحلة.</p>
    </div>`;
    return shell(STAGE_TITLES[stage] || 'مرحلة جديدة', 'استعدوا للمرحلة التالية', body, 'aud-intro');
  }

  function finishedCountdownInfo(status){
    const key = status + '::' + String(state.flow?.endedAtMs || state.flow?.updatedAt?.seconds || 'x');
    if(state.finishedKey !== key){
      state.finishedKey = key;
      state.finishedCountdownStartedAt = now();
      state.finalGeneralStartedAt = 0;
    }
    const elapsed = Math.floor((now() - state.finishedCountdownStartedAt)/1000);
    const left = Math.max(0, 5 - elapsed);
    return {left, done: elapsed >= 6};
  }

  function renderGeneralResults(stage, isFinal){
    const list = sortedGeneral();
    const table = rankingCards(list, totalScore, 'المجموع', false);
    const title = isFinal ? 'النتائج العامة النهائية' : 'النتائج العامة';
    const subtitle = stage ? `بعد انتهاء ${STAGE_TITLES[stage]}` : 'مجموع نقاط كل الفرق';
    return shell(title, subtitle, table + (isFinal ? renderPodium(false) : ''), isFinal ? 'aud-final-general' : 'aud-general');
  }

  function renderFinished(stage, finalAfterStage4){
    const info = finishedCountdownInfo(state.flow?.status || '');
    if(!info.done){
      return `<section class="aud-countdown-screen">
        <div class="aud-kicker">انتهت ${esc(STAGE_TITLES[stage] || 'المرحلة')}</div>
        <h1>استعدوا للنتائج</h1>
        <div class="aud-countdown-number">${info.left}</div>
        <p>سيتم عرض النتائج العامة بعد لحظات</p>
      </section>`;
    }
    if(finalAfterStage4){
      if(!state.finalGeneralStartedAt) state.finalGeneralStartedAt = now();
      const showPodium = now() - state.finalGeneralStartedAt > 9000;
      return showPodium ? renderPodium(true) : renderGeneralResults(stage, true);
    }
    return renderGeneralResults(stage, false);
  }

  function renderPodium(standalone){
    const top = sortedGeneral().slice(0,3);
    const first = top[0], second = top[1], third = top[2];
    const card = (t, place, label) => `<div class="aud-podium-place place-${place}">
      <div class="aud-medal">${place===1?'🥇':place===2?'🥈':'🥉'}</div>
      <strong>${esc(t ? teamName(t) : '—')}</strong>
      <span>${t && province(t)?esc(province(t)):' '}</span>
      <b>${t ? totalScore(t) : 0}</b>
      <small>${esc(label)}</small>
    </div>`;
    const body = `<div class="aud-podium">
      ${card(second,2,'المركز الثاني')}
      ${card(first,1,'المركز الأول')}
      ${card(third,3,'المركز الثالث')}
    </div>`;
    if(!standalone) return body;
    return shell('منصة الفائزين', 'مبارك للفرق الأولى', body, 'aud-podium-screen');
  }

  function getStage3Questions(){
    try{ if(window.SUFARAA_STAGE3_FINAL) return window.SUFARAA_STAGE3_FINAL.questions(); }catch(e){}
    return [];
  }
  function getStage4Questions(){
    try{ if(window.SUFARAA_STAGE4_FINAL) return window.SUFARAA_STAGE4_FINAL.questions(); }catch(e){}
    return [];
  }
  function stage3Board(){
    const cats = getStage3Questions();
    const used = state.stage3?.usedQuestions || {};
    const activeId = state.stage3?.activeQuestion?.id || '';
    if(!cats.length) return '<div class="aud-muted-box">لم يتم تحميل جدول أسئلة المرحلة الثالثة.</div>';
    return `<div class="aud-stage3-board">${cats.map(cat=>`<article>
      <h3>${esc(cat.title)}</h3>
      <div>${cat.questions.map(q=>`<span class="${used[q.id]?'used':''} ${activeId===q.id?'active':''}"><b>${esc(q.level)}</b><em>${Number(q.points||0)}</em></span>`).join('')}</div>
    </article>`).join('')}</div>`;
  }
  function resultStatusClass(r){ return r?.ok ? 'ok' : (Number(r?.points||0)<0 ? 'bad' : 'neutral'); }
  function answerCardsFromResults(results){
    const arr = Array.isArray(results) ? results : [];
    if(!arr.length) return '<div class="aud-muted-box">بانتظار إعلان إجابات الفرق...</div>';
    return `<div class="aud-answer-grid">${arr.map(r=>`<article class="aud-answer-card ${resultStatusClass(r)}">
      <strong>${esc(r.teamName || 'فريق')}</strong>
      <span>${r.skipped?'تخطى':esc(r.answer || 'لم يجب')}</span>
      <b>${Number(r.points||0)>0?'+':''}${Number(r.points||0)}</b>
      <small>${r.ok?'إجابة صحيحة':(Number(r.points||0)<0?'إجابة خاطئة':'بدون نقاط')}</small>
    </article>`).join('')}</div>`;
  }
  function answerStatusCards(answers){
    const a = answers || {};
    const teams = [...state.teams].sort((x,y)=>teamName(x).localeCompare(teamName(y),'ar'));
    if(!teams.length) return '';
    return `<div class="aud-answer-grid status-only">${teams.map(t=>{
      const ans = a[t.id] || {};
      const submitted = !!ans.submittedAtMs || !!ans.answer || !!ans.skipped;
      return `<article class="aud-answer-card ${submitted?'answered':'waiting'}"><strong>${esc(teamName(t))}</strong><span>${ans.skipped?'تخطى':(submitted?'تمت الإجابة':'بانتظار الإجابة')}</span>${ans.answer?`<small>${esc(ans.answer)}</small>`:''}</article>`;
    }).join('')}</div>`;
  }
  function renderStage3(){
    const st = String(state.stage3?.status || 'idle');
    const q = state.stage3?.activeQuestion || null;
    const turnName = state.stage3?.currentTurnTeamName || '';
    const chooseLeft = leftSeconds(state.stage3?.chooseEndsAtMs);
    const answerLeft = leftSeconds(state.stage3?.answerEndsAtMs);
    let body = '';
    if(st === 'idle'){
      body = `<div class="aud-muted-box big">بانتظار بدء جدول أسئلة المرحلة الثالثة من الميسر.</div>${stage3Board()}`;
    }else if(st === 'choosing'){
      body = `<div class="aud-stage3-head"><div><span>الدور الآن</span><strong>${esc(turnName || '—')}</strong></div><div class="aud-mini-timer"><b>${fmt(chooseLeft)}</b><span>وقت اختيار السؤال</span></div></div>${stage3Board()}`;
    }else{
      const showResults = ['revealing','results_done','finished'].includes(st) && Array.isArray(state.stage3?.results) && state.stage3.results.length;
      body = `<div class="aud-question-panel">
        <div class="aud-question-meta"><span>${esc(q?.category || 'المرحلة الثالثة')}</span><span>${esc(q?.level || '')}</span><span>${Number(q?.points || 0)} نقطة</span></div>
        <h2>${esc(q?.text || 'بانتظار اختيار السؤال')}</h2>
        ${st === 'question_open' ? `<div class="aud-big-timer ${answerLeft<=5?'danger':''}">${fmt(answerLeft)}</div>` : ''}
      </div>
      ${showResults ? answerCardsFromResults(state.stage3.results) : answerStatusCards(state.stage3?.answers || {})}
      <div class="aud-board-small">${stage3Board()}</div>`;
    }
    return shell('المرحلة الثالثة', 'جدول الأسئلة والسؤال المختار وإجابات الفرق', body, 'aud-stage3');
  }

  function answerCardsStage4(){
    const st = String(state.stage4?.status || 'idle');
    const results = state.stage4?.results || [];
    if(['revealing','results_done','finished'].includes(st) && results.length){
      return `<div class="aud-answer-grid">${results.map(r=>`<article class="aud-answer-card ${r.ok?'ok':'neutral'}">
        <strong>${esc(r.teamName || 'فريق')}</strong>
        <span>${r.skipped?'تخطى':esc(r.answer || 'لم يجب')}</span>
        <b>${Number(r.points||0)>0?'+':''}${Number(r.points||0)}</b>
        <small>${r.ok ? `متتالية ${Number(r.streak||0)}` : 'بدون نقاط'}</small>
      </article>`).join('')}</div>`;
    }
    return answerStatusCards(state.stage4?.answers || {});
  }
  function renderStage4(){
    const st = String(state.stage4?.status || 'idle');
    const q = state.stage4?.activeQuestion || getStage4Questions()[Number(state.stage4?.currentQuestionIndex || 0)] || null;
    const answerLeft = leftSeconds(state.stage4?.answerEndsAtMs);
    if(st === 'idle'){
      return shell('المرحلة الرابعة', 'بانتظار أمر الميسر لإظهار السؤال', `<div class="aud-stage-intro-card"><div class="aud-stage-number">4</div><h2>اثبتوا بالحق</h2><p>عند بدء السؤال سيظهر هنا مباشرة.</p></div>`, 'aud-stage4');
    }
    const body = `<div class="aud-question-panel stage4-q">
      <div class="aud-question-meta"><span>السؤال ${Number(state.stage4?.currentQuestionIndex||0)+1}</span><span>${Number(q?.points || 15)} نقطة أساسية</span></div>
      <h2>${esc(q?.text || 'بانتظار السؤال')}</h2>
      ${st === 'question_open' ? `<div class="aud-big-timer ${answerLeft<=5?'danger':''}">${fmt(answerLeft)}</div>` : ''}
    </div>${answerCardsStage4()}`;
    return shell('المرحلة الرابعة', 'السؤال المباشر وإجابات الفرق', body, 'aud-stage4');
  }

  function renderError(){
    return shell('تعذر تشغيل شاشة الجمهور', state.error || 'حدث خطأ غير معروف', '<div class="aud-muted-box">تأكد من الاتصال وFirebase ثم اضغط تحديث.</div>', 'aud-error');
  }

  function render(){
    if(!root) return;
    updateFooter();
    if(state.error){ root.innerHTML = renderError(); return; }
    const status = state.flow?.status || 'waiting_players';
    const st = stageFromStatus(status);
    const ph = phaseFromStatus(status);

    if(status === 'waiting_players') root.innerHTML = renderWaiting();
    else if(status === 'contest_finished' || status === 'final_results') root.innerHTML = renderFinished(4, true);
    else if(st && ph === 'intro') root.innerHTML = renderIntro(st);
    else if(st === 1 && ph === 'running') root.innerHTML = renderStageRanking(1);
    else if(st === 2 && ph === 'running') root.innerHTML = renderStageRanking(2);
    else if(st === 3 && ph === 'running') root.innerHTML = renderStage3();
    else if(st === 4 && ph === 'running') root.innerHTML = renderStage4();
    else if(st && ph === 'finished') root.innerHTML = renderFinished(st, st===4);
    else root.innerHTML = renderWaiting();
  }

  function attachEvents(){
    if(fullscreenBtn){
      fullscreenBtn.addEventListener('click', function(){
        try{
          if(document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
          else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
        }catch(e){}
      });
    }
    if(reloadBtn) reloadBtn.addEventListener('click', function(){ location.reload(); });
  }

  function subscribe(){
    if(typeof db === 'undefined' || !db || !db.collection){
      state.error = 'Firebase غير جاهز. تأكد من firebase-init.js.';
      render();
      return;
    }
    try{
      db.collection('meta').doc('gameFlow').onSnapshot(function(doc){
        state.connected = true; state.error = '';
        state.flow = Object.assign({status:'waiting_players'}, doc.exists ? (doc.data() || {}) : {});
        render();
      }, function(err){ state.error = err?.message || 'تعذر قراءة حالة المسابقة.'; render(); });

      db.collection('teams').onSnapshot(function(snapshot){
        state.connected = true; state.error = '';
        const arr=[]; snapshot.forEach(function(doc){ arr.push(Object.assign({id:doc.id}, doc.data()||{})); });
        state.teams = arr;
        render();
      }, function(err){ state.error = err?.message || 'تعذر قراءة الفرق.'; render(); });

      db.collection('meta').doc('stage3Final').onSnapshot(function(doc){
        state.stage3 = Object.assign({status:'idle', answers:{}, results:[]}, doc.exists ? (doc.data()||{}) : {});
        render();
      }, function(){ /* keep audience alive even if doc is missing */ });

      db.collection('meta').doc('stage4Final').onSnapshot(function(doc){
        state.stage4 = Object.assign({status:'idle', answers:{}, results:[]}, doc.exists ? (doc.data()||{}) : {});
        render();
      }, function(){ /* keep audience alive even if doc is missing */ });
    }catch(err){
      state.error = err?.message || 'حدث خطأ أثناء تشغيل شاشة الجمهور.';
      render();
    }
  }

  document.addEventListener('DOMContentLoaded', function(){
    attachEvents();
    render();
    subscribe();
    setInterval(render, 500);
  });
})();
