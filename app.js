// CAT Mock Portal - Vanilla JS single-page app
(function(){
  // config
  const SECTIONS = [
    {id:'VARC', title:'Verbal Ability & RC', questions:24},
    {id:'DILR', title:'Data Interpretation & Logical Reasoning', questions:20},
    {id:'QA', title:'Quantitative Ability', questions:22}
  ];
  const MARKS_CORRECT = 3, MARKS_WRONG = -1;
  const PERCENTILE_TABLE = [
    {score:102,pct:100},
    {score:90,pct:99.5},
    {score:80,pct:99},
    {score:66,pct:98},
    {score:57,pct:95},
    {score:45,pct:90},
    {score:35,pct:80},
    {score:25,pct:70},
    {score:15,pct:50},
    {score:5,pct:20}
  ];

  // state
  let bank = {}; // sectionId -> questions[]
  let currentSectionIndex = 0;
  let currentQuestionIndex = 0;
  let answers = {}; // qid -> {choice, marked, timeSpent}
  let timers = []; // seconds remaining per section
  let timerInterval = null;
  let running = false;

  // helpers
  function randInt(min,max){return Math.floor(Math.random()*(max-min+1))+min;}
  function shuffle(a){return a.sort(()=>Math.random()-0.5);}
  function formatTime(s){const m=Math.floor(s/60).toString().padStart(2,'0');const sec=(s%60).toString().padStart(2,'0');return m+':'+sec;}

  // question generator (synthetic realistic style)
  function genQuestion(sectionId, idx){
    const qid = sectionId + '-' + (idx+1);
    const mcqProb = 0.85;
    const mcq = Math.random() < mcqProb;
    if(sectionId==='VARC'){
      if(Math.random()<0.5){
        const q = 'Choose the option that best completes: "The committee's recommendation was ____ by the board."';
        const opts = shuffle(['accepted','rebuffed','construed','postponed']);
        return {id:qid, section:sectionId, text:q, options:opts, answer:'accepted', mcq:true};
      }else{
        const passage = 'A study of urban biodiversity shows that micro-habitats created by human activity can both harm and unexpectedly support species diversity.';
        const q = passage + ' Q: Which statement is most supported?';
        const opts = shuffle(['Human activity always harms biodiversity','Micro-habitats can sometimes support species','Biodiversity is unaffected','Micro-habitats reduce biodiversity']);
        return {id:qid, section:sectionId, text:q, options:opts, answer:'Micro-habitats can sometimes support species', mcq:true};
      }
    }
    if(sectionId==='DILR'){
      if(Math.random()<0.6){
        const total = randInt(60,200);
        const aPct = randInt(20,60); const bPct = randInt(10,30);
        const aVal = Math.round(total*aPct/100); const bVal = Math.round(total*bPct/100);
        const correct = '' + (aVal - bVal);
        const opts = shuffle([correct, ''+(aVal - bVal + randInt(1,6)), ''+Math.max(1, aVal-bVal - randInt(1,6)), ''+(aVal - bVal + randInt(7,12))]);
        const q = 'Table: Total = '+total+'. If A is '+aPct+'% and B is '+bPct+'% of total, what is A - B?';
        return {id:qid, section:sectionId, text:q, options:opts, answer:correct, mcq:true};
      }else{
        const q = 'LR puzzle: Four candidates A,B,C,D scored distinct marks. If A>B and C>D and A<C, who scored the highest? (Type answer)';
        return {id:qid, section:sectionId, text:q, options:null, answer:'C', mcq:false};
      }
    }
    if(sectionId==='QA'){
      const x = randInt(2,12); const y = randInt(2,12);
      const correct = ((x*x + y*y)/(x*y)).toFixed(2);
      const opts = shuffle([correct, (x+y).toFixed(2), (x*y).toFixed(2), (x - x*y).toFixed(2)]);
      const q = 'If x='+x+' and y='+y+', what is (x^2 + y^2) / (x*y) ?';
      return {id:qid, section:sectionId, text:q, options:opts, answer:correct, mcq:true};
    }
    // fallback
    return {id:qid, section:sectionId, text:'Placeholder '+qid, options:['A','B','C','D'], answer:'A', mcq:true};
  }

  function generateBank(){
    const map = {};
    SECTIONS.forEach(s=>{
      const arr = [];
      for(let i=0;i<s.questions;i++) arr.push(genQuestion(s.id,i));
      map[s.id]=arr;
    });
    return map;
  }

  function estimatePercentile(score){
    for(let i=0;i<PERCENTILE_TABLE.length;i++){
      if(score >= PERCENTILE_TABLE[i].score) return PERCENTILE_TABLE[i].pct;
    }
    const last = PERCENTILE_TABLE[PERCENTILE_TABLE.length-1];
    if(score <= last.score) return Math.round(last.pct * (score/last.score));
    return 100;
  }

  // UI wiring
  const el = id=>document.getElementById(id);
  const startBtn = el('start-btn');
  const durationSelect = el('duration-select');
  const lobby = el('lobby');
  const exam = el('exam');
  const sectionTitle = el('section-title');
  const timerEl = el('timer');
  const sectionList = el('section-list');
  const questionContainer = el('question-container');
  const pauseBtn = el('pause-btn');
  const nextSectionBtn = el('next-section-btn');
  const submitBtn = el('submit-btn');
  const prevQ = el('prev-q');
  const nextQ = el('next-q');
  const markReview = el('mark-review');
  const summaryEl = el('summary');
  const resultsDiv = el('results');
  const resultsSummary = el('results-summary');
  const resultsDetails = el('results-details');
  const downloadReport = el('download-report');
  const retakeBtn = el('retake-btn');

  function renderSectionList(){
    sectionList.innerHTML='';
    SECTIONS.forEach((s,i)=>{
      const li = document.createElement('li');
      li.innerHTML = '<strong>'+s.id+'</strong> - '+s.title + ' <span style="float:right">'+formatTime(timers[i])+'</span>';
      if(i===currentSectionIndex) li.style.background='#eef2ff';
      sectionList.appendChild(li);
    });
  }

  function renderSummary(){
    let html = '';
    SECTIONS.forEach(s=>{
      const qs = bank[s.id];
      let answered=0, marked=0;
      qs.forEach(q=>{ const a=answers[q.id]; if(a && a.choice) answered++; if(a && a.marked) marked++; });
      html += '<div class="summary-item"><div>'+s.id+'</div><div>'+answered+' / '+qs.length+'</div></div>';
    });
    summaryEl.innerHTML = html;
  }

  function renderQuestion(){
    const s = SECTIONS[currentSectionIndex];
    const qs = bank[s.id];
    const q = qs[currentQuestionIndex];
    sectionTitle.textContent = s.id + ' — ' + s.title + ' (Q ' + (currentQuestionIndex+1) + ' of '+qs.length+')';
    questionContainer.innerHTML = '';
    const qdiv = document.createElement('div'); qdiv.className='q-card';
    qdiv.innerHTML = '<div style="color:var(--muted);font-size:13px;">'+q.id+'</div><div style="margin-top:8px;">'+escapeHtml(q.text)+'</div>';
    if(q.mcq){
      const optsDiv = document.createElement('div'); optsDiv.className='options';
      q.options.forEach(opt=>{
        const b = document.createElement('div'); b.className='option'; b.textContent = opt;
        const existing = answers[q.id];
        if(existing && existing.choice === opt) b.classList.add('selected');
        b.onclick = ()=>{ selectOption(q, opt); renderQuestion(); renderSummary(); };
        optsDiv.appendChild(b);
      });
      qdiv.appendChild(optsDiv);
    } else {
      const input = document.createElement('input'); input.type='text'; input.value = (answers[q.id] && answers[q.id].choice) || '';
      input.style.width='100%'; input.style.padding='8px'; input.style.marginTop='10px'; input.oninput = (e)=>{ selectOption(q, e.target.value); renderSummary(); };
      const hint = document.createElement('div'); hint.className='note'; hint.textContent='TITA (no negative marking)';
      qdiv.appendChild(input); qdiv.appendChild(hint);
    }
    questionContainer.appendChild(qdiv);
    // mark for review visual
    if(answers[q.id] && answers[q.id].marked) qdiv.classList.add('marked');
  }

  function selectOption(q, choice){
    answers[q.id] = answers[q.id] || {choice:null, marked:false, timeSpent:0};
    answers[q.id].choice = choice;
  }

  function escapeHtml(str){ return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  function startTimers(durationMin){
    timers = SECTIONS.map(()=> durationMin*60 );
    renderSectionList();
    updateTimerDisplay();
  }

  function updateTimerDisplay(){
    timerEl.textContent = formatTime(timers[currentSectionIndex]);
    renderSectionList();
  }

  function startInterval(){
    if(timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(()=>{
      if(running){
        timers[currentSectionIndex] = Math.max(0, timers[currentSectionIndex]-1);
        // track timeSpent for question
        const s = SECTIONS[currentSectionIndex]; const q = bank[s.id][currentQuestionIndex];
        answers[q.id] = answers[q.id] || {choice:null, marked:false, timeSpent:0};
        answers[q.id].timeSpent = (answers[q.id].timeSpent || 0) + 1;
        updateTimerDisplay();
        if(timers[currentSectionIndex]===0){
          // auto move
          running = false;
          alert('Time up for section ' + SECTIONS[currentSectionIndex].id + '. Moving to next section.');
          if(currentSectionIndex < SECTIONS.length-1){
            currentSectionIndex++;
            currentQuestionIndex = 0;
            updateTimerDisplay();
            renderQuestion();
            renderSummary();
          } else {
            // final section finished
            submitExam();
          }
        }
      }
    },1000);
  }

  function toggleRunning(){
    running = !running;
    pauseBtn.textContent = running ? 'Pause' : 'Resume';
  }

  function goToNextSection(){
    if(currentSectionIndex < SECTIONS.length-1){
      currentSectionIndex++;
      currentQuestionIndex = 0;
      renderQuestion();
      updateTimerDisplay();
      renderSummary();
    } else alert('This is the last section.');
  }

  function submitExam(){
    if(!confirm('Submit exam now?')) return;
    // compute scores
    const sectionScores = {};
    let total = 0;
    SECTIONS.forEach(s=>{
      const qs = bank[s.id];
      let sec = 0;
      qs.forEach(q=>{
        const a = answers[q.id];
        if(!a || a.choice===undefined || a.choice===null || a.choice==='') return;
        if(q.mcq){
          if(a.choice === q.answer) sec += MARKS_CORRECT; else sec += MARKS_WRONG;
        } else {
          if((a.choice||'').toString().trim().toLowerCase() === (q.answer||'').toString().trim().toLowerCase()) sec += MARKS_CORRECT;
        }
      });
      sectionScores[s.id] = sec;
      total += sec;
    });
    const percentile = estimatePercentile(Math.round(total));
    showResults({sectionScores, total, percentile, answers});
  }

  function showResults(res){
    exam.classList.add('hidden');
    resultsDiv.classList.remove('hidden');
    resultsSummary.innerHTML = '<div><strong>Total score:</strong> '+res.total+'</div><div><strong>Estimated percentile:</strong> '+res.percentile+'</div>';
    let html = '<h3>Section-wise</h3><ul>';
    for(const k in res.sectionScores) html += '<li>'+k+': '+res.sectionScores[k]+' marks</li>';
    html += '</ul>';
    // simple analysis: speed, attempted, accuracy
    html += '<h3>Detailed</h3>';
    SECTIONS.forEach(s=>{
      const qs = bank[s.id];
      let attempted=0, correct=0, wrong=0, timeSpent=0;
      qs.forEach(q=>{
        const a = res.answers[q.id];
        if(a && a.choice){ attempted++; if(q.mcq){ if(a.choice===q.answer) correct++; else wrong++; } else { if((a.choice||'').toString().trim().toLowerCase() === (q.answer||'').toString().trim().toLowerCase()) correct++; else wrong++; } timeSpent += a.timeSpent || 0; }
      });
      const avgTime = attempted ? Math.round(timeSpent/attempted) : 0;
      html += '<div class="card" style="margin-top:8px;padding:8px"><strong>'+s.id+'</strong> — Attempted: '+attempted+'/'+qs.length+', Correct: '+correct+', Wrong: '+wrong+', Avg time(q): '+avgTime+'s</div>';
    });
    resultsDetails.innerHTML = html;

    downloadReport.onclick = ()=>{
      const blob = new Blob([JSON.stringify({results:res, meta:{sections:SECTIONS}},null,2)], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href=url; a.download='cat_mock_report.json'; a.click();
    };
    retakeBtn.onclick = ()=> location.reload();
    window.scrollTo(0,0);
  }

  // navigation events
  startBtn.onclick = ()=>{
    // generate bank and begin
    bank = generateBank();
    const durationMin = parseInt(durationSelect.value || '40',10);
    startTimers(durationMin);
    currentSectionIndex = 0; currentQuestionIndex = 0; answers = {};
    lobby.classList.add('hidden'); exam.classList.remove('hidden'); resultsDiv.classList.add('hidden');
    renderQuestion(); renderSummary();
    running = true; pauseBtn.textContent='Pause'; startInterval();
  };

  pauseBtn.onclick = ()=>{ toggleRunning(); };
  nextSectionBtn.onclick = ()=>{ goToNextSection(); };
  prevQ.onclick = ()=>{ if(currentQuestionIndex>0){ currentQuestionIndex--; renderQuestion(); } };
  nextQ.onclick = ()=>{ const s=SECTIONS[currentSectionIndex]; if(currentQuestionIndex < bank[s.id].length-1){ currentQuestionIndex++; renderQuestion(); } };
  markReview.onclick = ()=>{ const s=SECTIONS[currentSectionIndex]; const q=bank[s.id][currentQuestionIndex]; answers[q.id] = answers[q.id] || {choice:null, marked:false, timeSpent:0}; answers[q.id].marked = !answers[q.id].marked; renderQuestion(); renderSummary(); };

  submitBtn.onclick = submitExam;

  // initial UI setup
  function initUI(){
    // populate section list container (static)
    renderSectionList();
    renderSummary();
  }
  initUI();

})();
