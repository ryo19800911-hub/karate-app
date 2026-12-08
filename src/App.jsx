import React, { useState, useEffect, useRef } from 'react';
import { db, auth, googleProvider } from './firebase';
import { 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  serverTimestamp, 
  collection, 
  query, 
  orderBy, 
  getDocs 
} from 'firebase/firestore';

// PWA更新フック
import { useRegisterSW } from 'virtual:pwa-register/react';

// 日付取得ユーティリティ
const getTodayString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const defaultKataGuides = {
  'クルルンファ': '・四股立ち移行時の腸腰筋引き込み\n・猫足立ちでの等尺性収縮とタメ\n・転身時の距骨アライメント維持',
  'セーパイ': '・初動の脱力と足裏アーチでの床反力\n・掌底受けから突きへの連動\n・三戦立ちの締めを緩めない',
  'スーパーリンペイ': '・長大な運足での軸の安定\n・呼吸法と丹田の連動\n・終盤の連続技でも重心の高さを一定に保つ',
  'サンセール': '・前進・後退時の重心移動のスムーズさ\n・肘当ての極めと脇の締め',
  'シソーチン': '・四股立ちでの粘り強いタメ\n・挟み受けと足裏の接地感',
  'ゲキサイ': '・基本立ち方の正確さ\n・突き・蹴りの引き手の位置と初速'
};

export default function App() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginError, setLoginError] = useState('');

  // ボトムナビゲーションの状態
  const [activeBottomTab, setActiveBottomTab] = useState('home'); 

  // クラッシュ防止のための安全な初期化
  const [initialState] = useState(() => {
    const id = Date.now();
    return {
      katas: [{ id, name: '', partFront: 0, partMid: 0, partBack: 0, full: 0, memo: '' }],
      memoIds: [id]
    };
  });

  // 記録用ステート
  const [targetDate, setTargetDate] = useState(() => getTodayString());
  const [isLoadingDate, setIsLoadingDate] = useState(false);
  const [fatigue, setFatigue] = useState(3);
  const [sleep, setSleep] = useState(4);
  const [kataList, setKataList] = useState(['クルルンファ', 'セーパイ', 'スーパーリンペイ', 'サンセール', 'シソーチン', 'ゲキサイ']);
  const [practicedKatas, setPracticedKatas] = useState(initialState.katas);
  const [openMemoIds, setOpenMemoIds] = useState(initialState.memoIds);
  const [addingKataForId, setAddingKataForId] = useState(null);
  const [newKataName, setNewKataName] = useState('');
  const newKataCardRef = useRef(null);
  
  // ナレッジ用ステート
  const [selectedGuideKata, setSelectedGuideKata] = useState('クルルンファ');
  const [kataGuides, setKataGuides] = useState(defaultKataGuides);
  const [currentGuideText, setCurrentGuideText] = useState(defaultKataGuides['クルルンファ'] || '');
  const [isSavingGuide, setIsSavingGuide] = useState(false);

  // 意識・テーマ・分析用ステート
  const [themeList, setThemeList] = useState([
    '四股立ちで腸腰筋を深く引き込む', '突き終わりは足裏アーチで床を掴む', '等尺性収縮の維持（タメを長く）', '距骨のアライメントを崩さない'
  ]);
  const [activeThemes, setActiveThemes] = useState(['四股立ちで腸腰筋を深く引き込む']);
  const [isAddingTheme, setIsAddingTheme] = useState(false);
  const [newThemeName, setNewThemeName] = useState('');
  const [editingThemeIndex, setEditingThemeIndex] = useState(null);
  const [editThemeText, setEditThemeText] = useState('');
  const [goodFeelingLog, setGoodFeelingLog] = useState('');
  const [videoFiles, setVideoFiles] = useState([]);
  const [selfAnalysis, setSelfAnalysis] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [submissionTarget, setSubmissionTarget] = useState('道場・先生へ提出');
  const [isSaving, setIsSaving] = useState(false);

  // 履歴用ステート
  const [historyView, setHistoryView] = useState('list');
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const [periodType, setPeriodType] = useState('week');
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [calYear, setCalYear] = useState(currentYear);
  const [calMonth, setCalMonth] = useState(currentMonth);
  const [timelineKata, setTimelineKata] = useState('クルルンファ');
  const [allPastLogs, setAllPastLogs] = useState([]);

  // エラー保護用の安全な配列変換
  const safePracticedKatas = Array.isArray(practicedKatas) ? practicedKatas : [];
  const safeOpenMemoIds = Array.isArray(openMemoIds) ? openMemoIds : [];
  const safeThemeList = Array.isArray(themeList) ? themeList : [];
  const safeActiveThemes = Array.isArray(activeThemes) ? activeThemes : [];
  const safeVideoFiles = Array.isArray(videoFiles) ? videoFiles : [];
  const safeAllPastLogs = Array.isArray(allPastLogs) ? allPastLogs : [];
  const safeKataList = Array.isArray(kataList) && kataList.length > 0 ? kataList : ['クルルンファ'];

  // === 認証の監視 ===
  useEffect(() => {
    getRedirectResult(auth).catch((err) => console.warn(err));
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setLoginError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        try {
          await signInWithRedirect(auth, googleProvider);
        } catch (redirectErr) {
          setLoginError("ログインできませんでした。SafariかChromeの通常ウィンドウで開いてください。");
        }
      } else {
        setLoginError("ログイン失敗: " + err.message);
      }
    }
  };

  const handleLogout = async () => {
    if (window.confirm("ログアウトしますか？")) await signOut(auth);
  };

  // === データ一括取得 ===
  const fetchLogs = async () => {
    if (!currentUser) return;
    try {
      const q = query(collection(db, "users", currentUser.uid, "training_logs"), orderBy("date", "desc"));
      const querySnapshot = await getDocs(q);
      const logs = [];
      querySnapshot.forEach((d) => logs.push({ id: d.id, ...d.data() }));
      setAllPastLogs(logs);
      if (logs.length > 0 && Array.isArray(logs[0].practicedKatas) && logs[0].practicedKatas.length > 0) {
        setTimelineKata(logs[0].practicedKatas[0].name || 'クルルンファ');
      }
    } catch (error) {
      console.error("過去ログ取得失敗:", error);
    }
  };

  useEffect(() => {
    if (currentUser) fetchLogs();
  }, [currentUser]);

  // マスターの読み込み（初回のみ）
  useEffect(() => {
    if (!currentUser) return;
    const loadAllKataGuides = async () => {
      try {
        const docRef = doc(db, "users", currentUser.uid, "kata_knowledge", "personal_guides");
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const cloudGuides = docSnap.data().guides || {};
          const mergedGuides = { ...defaultKataGuides, ...cloudGuides };
          setKataGuides(mergedGuides);
          
          if (mergedGuides[selectedGuideKata] !== undefined) {
            setCurrentGuideText(mergedGuides[selectedGuideKata]);
          }
        } else {
          setKataGuides(defaultKataGuides);
        }
      } catch (err) {
        console.error("メモ読み込みエラー:", err);
      }
    };
    loadAllKataGuides();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]); 

  // 日別データの読み込み
  useEffect(() => {
    if (!currentUser || activeBottomTab !== 'record') return;
    const loadDateData = async () => {
      setIsLoadingDate(true);
      try {
        const docRef = doc(db, "users", currentUser.uid, "training_logs", targetDate || getTodayString());
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.fatigue !== undefined) setFatigue(data.fatigue);
          if (data.sleep !== undefined) setSleep(data.sleep);
          if (data.practicedKatas && Array.isArray(data.practicedKatas) && data.practicedKatas.length > 0) {
            setPracticedKatas(data.practicedKatas);
            if (data.practicedKatas[0] && data.practicedKatas[0].id) {
              setOpenMemoIds([data.practicedKatas[0].id]);
            }
          }
          if (data.activeThemes && Array.isArray(data.activeThemes)) setActiveThemes(data.activeThemes);
          if (data.goodFeelingLog !== undefined) setGoodFeelingLog(data.goodFeelingLog);
          if (data.videoFileNames && Array.isArray(data.videoFileNames)) setVideoFiles(data.videoFileNames);
          if (data.selfAnalysis !== undefined) setSelfAnalysis(data.selfAnalysis);
          if (data.nextAction !== undefined) setNextAction(data.nextAction);
          if (data.submissionTarget) setSubmissionTarget(data.submissionTarget);
        } else {
          const newId = Date.now();
          setFatigue(3); setSleep(4);
          setPracticedKatas([{ id: newId, name: '', partFront: 0, partMid: 0, partBack: 0, full: 0, memo: '' }]);
          setOpenMemoIds([newId]); setActiveThemes([]); setGoodFeelingLog('');
          setVideoFiles([]); setSelfAnalysis(''); setNextAction('');
        }
      } catch (err) {
        console.error("日別データ取得エラー:", err);
      } finally {
        setIsLoadingDate(false);
      }
    };
    loadDateData();
  }, [currentUser, targetDate, activeBottomTab, safeKataList]);

  const handleSelectGuideKata = (kataName) => {
    setSelectedGuideKata(kataName);
    setCurrentGuideText(kataGuides[kataName] || '');
  };

  const handlePracticedKataChange = (id, field, value) => {
    if (field === 'name' && value === 'add_new') { setAddingKataForId(id); return; }
    setPracticedKatas(prev => (Array.isArray(prev) ? prev : []).map(pk => pk && pk.id === id ? { ...pk, [field]: value } : pk));
  };

  const handleCountStep = (id, field, delta) => {
    setPracticedKatas(prev => (Array.isArray(prev) ? prev : []).map(pk => {
      if (pk && pk.id === id) {
        const current = Number(pk[field]) || 0;
        const next = Math.max(0, current + delta);
        return { ...pk, [field]: next };
      }
      return pk;
    }));
  };

  const submitNewKataName = (id) => {
    const trimmed = (newKataName || '').trim();
    if (!trimmed) return;
    if (!safeKataList.includes(trimmed)) {
      setKataList(prev => [...(Array.isArray(prev) ? prev : []), trimmed]);
      if (!kataGuides[trimmed]) setKataGuides(prev => ({ ...prev, [trimmed]: '' }));
    }
    setPracticedKatas(prev => (Array.isArray(prev) ? prev : []).map(pk => pk && pk.id === id ? { ...pk, name: trimmed } : pk));
    setAddingKataForId(null);
    setNewKataName('');
  };

  const toggleMemo = (id) => {
    setOpenMemoIds(prev => {
      const p = Array.isArray(prev) ? prev : [];
      return p.includes(id) ? p.filter(i => i !== id) : [...p, id];
    });
  };

  const toggleTheme = (theme) => {
    setActiveThemes(prev => {
      const p = Array.isArray(prev) ? prev : [];
      return p.includes(theme) ? p.filter(t => t !== theme) : [...p, theme];
    });
  };

  const handleAddTheme = () => {
    const trimmed = (newThemeName || '').trim();
    if (!trimmed) return;
    if (!safeThemeList.includes(trimmed)) {
      setThemeList(prev => [...(Array.isArray(prev) ? prev : []), trimmed]);
      setActiveThemes(prev => [...(Array.isArray(prev) ? prev : []), trimmed]);
    }
    setIsAddingTheme(false);
    setNewThemeName('');
  };

  const handleStartEditTheme = (index, currentText) => {
    setEditingThemeIndex(index);
    setEditThemeText(currentText);
  };

  const handleSaveEditTheme = (index) => {
    const trimmed = (editThemeText || '').trim();
    if (!trimmed) return;
    const oldTheme = safeThemeList[index];
    const updated = [...safeThemeList];
    updated[index] = trimmed;
    setThemeList(updated);
    setActiveThemes(prev => (Array.isArray(prev) ? prev : []).map(t => t === oldTheme ? trimmed : t));
    setEditingThemeIndex(null);
  };

  const handleRemoveTheme = (themeToRemove) => {
    if (window.confirm(`タグ「${themeToRemove}」を削除しますか？`)) {
      setThemeList(prev => (Array.isArray(prev) ? prev : []).filter(t => t !== themeToRemove));
      setActiveThemes(prev => (Array.isArray(prev) ? prev : []).filter(t => t !== themeToRemove));
    }
  };

  const handleFileSelect = (e) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    if (files.length > 0) {
      setVideoFiles(prev => {
        const p = Array.isArray(prev) ? prev : [];
        return [...p, ...files.map(f => f.name || '動画ファイル')];
      });
    }
    e.target.value = '';
  };

  const handleAddPracticedKata = () => {
    const newId = Date.now();
    setPracticedKatas(prev => [...(Array.isArray(prev) ? prev : []), { id: newId, name: '', partFront: 0, partMid: 0, partBack: 0, full: 0, memo: '' }]);
    setOpenMemoIds(prev => [...(Array.isArray(prev) ? prev : []), newId]);
    setTimeout(() => {
      newKataCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  const handleRemovePracticedKata = (id) => {
    if (safePracticedKatas.length > 1) {
      setPracticedKatas(prev => (Array.isArray(prev) ? prev : []).filter(pk => pk && pk.id !== id));
      setOpenMemoIds(prev => (Array.isArray(prev) ? prev : []).filter(memoId => memoId !== id));
    }
  };

  // 保存処理 (画面遷移なし・未選択の形は除外／回数入力済みの場合は警告)
  const handleSaveToFirestore = async (isSubmit) => {
    if (!currentUser || isSaving) return;

    const hasUnnamedWithCount = safePracticedKatas.some(pk => {
      if (!pk) return false;
      const isUnnamed = !pk.name || pk.name.trim() === '';
      const totalCount = (Number(pk.partFront) || 0) + (Number(pk.partMid) || 0) + (Number(pk.partBack) || 0) + (Number(pk.full) || 0);
      return isUnnamed && totalCount > 0;
    });

    if (hasUnnamedWithCount) {
      alert('⚠️ 回数が入力されている枠の「形名」を選択してください。');
      return;
    }

    setIsSaving(true);
    try {
      const validKatas = safePracticedKatas.filter(
        pk => pk && typeof pk.name === 'string' && pk.name.trim() !== ''
      );
      const logData = {
        date: targetDate || getTodayString(), userId: currentUser.uid, userEmail: currentUser.email,
        userName: currentUser.displayName || '選手', fatigue, sleep, practicedKatas: validKatas,
        activeThemes: safeActiveThemes, goodFeelingLog, videoFileNames: safeVideoFiles, selfAnalysis,
        nextAction, submissionTarget: isSubmit ? submissionTarget : null,
        isSubmitted: isSubmit, updatedAt: serverTimestamp(),
      };
      const docRef = doc(db, "users", currentUser.uid, "training_logs", targetDate || getTodayString());
      await setDoc(docRef, logData, { merge: true });
      await fetchLogs();
      alert(isSubmit ? `☁️ 添削依頼を完了しました！` : `☁️ 稽古ログを記録しました！`);
    } catch (error) {
      alert("保存に失敗しました: " + error.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveKataGuide = async () => {
    if (!currentUser) return;
    setIsSavingGuide(true);
    try {
      const updated = { ...kataGuides, [selectedGuideKata]: currentGuideText };
      setKataGuides(updated);
      
      const docRef = doc(db, "users", currentUser.uid, "kata_knowledge", "personal_guides");
      await setDoc(docRef, { guides: updated, updatedAt: serverTimestamp() }, { merge: true });
      alert(`📘 「${selectedGuideKata}」の打ち方メモを更新しました！`);
    } catch (err) {
      alert("保存失敗: " + err.message);
    } finally {
      setIsSavingGuide(false);
    }
  };

  const renderStars = (value, setter) => (
    <div className="flex gap-2">
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" onClick={() => setter(i)} className={`text-3xl ${i <= (Number(value) || 0) ? 'text-yellow-500' : 'text-gray-300'}`}>★</button>
      ))}
    </div>
  );

  const renderRightStackCounter = (pkId, field, label) => {
    const found = safePracticedKatas.find(k => k && k.id === pkId);
    const value = found && found[field] ? Number(found[field]) || 0 : 0;

    return (
      <div className="flex flex-col bg-white p-1 rounded-lg border border-gray-200 shadow-xs">
        <span className="text-[11px] font-bold text-gray-500 text-center mb-1">{label}</span>
        <div className="flex items-stretch border border-gray-300 rounded-md overflow-hidden bg-white h-10">
          <input type="number" value={value === 0 ? '' : value} onChange={e => handlePracticedKataChange(pkId, field, e.target.value === '' ? 0 : Number(e.target.value))} placeholder="0" className="flex-1 text-center font-black text-lg py-1 bg-white text-gray-900 focus:outline-none min-w-0"/>
          <div className="flex flex-col border-l border-gray-200 w-8 shrink-0">
            <button type="button" onClick={() => handleCountStep(pkId, field, 1)} className="flex-1 flex items-center justify-center bg-blue-50 hover:bg-blue-100 text-blue-900 font-extrabold text-[10px] border-b border-gray-200">▲</button>
            <button type="button" onClick={() => handleCountStep(pkId, field, -1)} className="flex-1 flex items-center justify-center bg-gray-50 hover:bg-gray-100 text-gray-600 font-extrabold text-[10px]">▼</button>
          </div>
        </div>
      </div>
    );
  };

  const renderCalendar = (year, month, setY, setM, onDateClick) => (
    <div>
      <div className="flex justify-between items-center mb-2">
        <button type="button" onClick={() => { if(month===1){setM(12);setY(year-1)}else{setM(month-1)} }} className="px-3 py-1 font-bold text-gray-500 hover:bg-gray-100 rounded">◀</button>
        <span className="font-bold text-sm text-gray-800">{year}年 {month}月</span>
        <button type="button" onClick={() => { if(month===12){setM(1);setY(year+1)}else{setM(month+1)} }} className="px-3 py-1 font-bold text-gray-500 hover:bg-gray-100 rounded">▶</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {['日', '月', '火', '水', '木', '金', '土'].map((d, i) => (
          <div key={d} className={`text-[10px] font-bold pb-1 ${i===0?'text-red-500':i===6?'text-blue-500':'text-gray-500'}`}>{d}</div>
        ))}
        {Array.from({ length: new Date(year, month - 1, 1).getDay() }).map((_, i) => <div key={`empty-${i}`} />)}
        {Array.from({ length: new Date(year, month, 0).getDate() }).map((_, i) => {
          const day = i + 1;
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const logForDate = safeAllPastLogs.find(log => log && log.date === dateStr);
          const isToday = dateStr === getTodayString();
          return (
            <button
              key={day} type="button" onClick={() => onDateClick(dateStr)}
              className={`aspect-square flex flex-col items-center justify-start pt-1 rounded-lg border transition-all ${
                logForDate ? 'bg-blue-50 border-blue-200 text-blue-900 shadow-sm font-bold' : 'bg-transparent border-transparent text-gray-600'
              } ${isToday ? 'ring-2 ring-blue-500' : ''}`}
            >
              <span className="text-xs">{day}</span>
              <div className="h-1.5 flex items-center mt-0.5">{logForDate && <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>}</div>
            </button>
          );
        })}
      </div>
    </div>
  );

  // === 🏠 ホーム (ダッシュボード) ===
  const renderHome = () => {
    const today = new Date();
    const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    let monthTotal = 0; let totalTotal = 0; let activeDaysMonth = 0;

    safeAllPastLogs.forEach(log => {
      if (!log) return;
      const dateStr = log.date || log.id;
      let logTotal = 0;
      if (log.practicedKatas && Array.isArray(log.practicedKatas)) {
        log.practicedKatas.forEach(pk => {
          if (!pk) return;
          logTotal += (Number(pk.partFront)||0) + (Number(pk.partMid)||0) + (Number(pk.partBack)||0) + (Number(pk.full)||0);
        });
      }
      totalTotal += logTotal;
      if (dateStr && typeof dateStr === 'string' && dateStr.startsWith(currentMonthStr)) { monthTotal += logTotal; activeDaysMonth++; }
    });

    const latestLogWithAction = safeAllPastLogs.find(l => l && typeof l.nextAction === 'string' && l.nextAction.trim() !== '');

    return (
      <div className="p-4 space-y-5">
        <div className="bg-red-600 text-white rounded-2xl p-4 shadow-lg bg-gradient-to-br from-red-600 to-red-700">
          <div className="flex justify-between items-end mb-4 border-b border-red-500/50 pb-3">
            <h2 className="text-2xl font-black">{calYear}年 {calMonth}月</h2>
            <div className="text-right">
              <span className="text-[10px] text-red-200 block font-bold">今月の稽古日数</span>
              <span className="text-2xl font-black">{activeDaysMonth} <span className="text-xs font-normal">日</span></span>
            </div>
          </div>
          <div className="bg-white text-gray-800 rounded-xl p-3 shadow-inner">
             {renderCalendar(calYear, calMonth, setCalYear, setCalMonth, (date) => {
               setTargetDate(date); setActiveBottomTab('record');
             })}
          </div>
          <div className="mt-4 flex gap-3 text-center">
            <div className="flex-1 bg-white/10 rounded-xl p-2.5 backdrop-blur-sm border border-white/20">
              <span className="block text-[10px] text-red-100 font-bold mb-0.5">今月の総練習量</span>
              <span className="font-black text-xl">{monthTotal} <span className="text-xs font-normal">回</span></span>
            </div>
            <div className="flex-1 bg-white/10 rounded-xl p-2.5 backdrop-blur-sm border border-white/20">
              <span className="block text-[10px] text-red-100 font-bold mb-0.5">総合累計</span>
              <span className="font-black text-xl">{totalTotal} <span className="text-xs font-normal">回</span></span>
            </div>
          </div>
        </div>

        <button 
          type="button"
          onClick={() => { setTargetDate(getTodayString()); setActiveBottomTab('record'); }} 
          className="w-full bg-blue-900 hover:bg-blue-800 text-white font-black py-4 rounded-2xl shadow-xl active:scale-95 transition-transform flex justify-center items-center gap-3 border-2 border-blue-950"
        >
          <span className="text-2xl">🥋</span> 
          <span className="text-lg">今日の稽古を追加する</span>
        </button>

        {latestLogWithAction && (
          <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm relative overflow-hidden mb-4">
            <div className="absolute top-0 left-0 w-1.5 h-full bg-red-500"></div>
            <div className="flex justify-between items-center mb-2 pl-2">
              <div className="flex items-center gap-1.5 text-gray-800">
                <span className="text-base">🔥</span>
                <h3 className="font-bold text-sm">前回からの課題・修正点</h3>
              </div>
              <span className="text-[10px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{latestLogWithAction.date}</span>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed font-bold bg-gray-50 p-3 rounded-xl ml-2 border border-gray-100 whitespace-pre-wrap">
              {latestLogWithAction.nextAction}
            </p>
          </div>
        )}
      </div>
    );
  };

  // === 📝 記録画面 ===
  const renderRecord = () => (
    <div className="pb-32">
      <div className="p-4 space-y-6">
        <div className="flex items-center gap-2 bg-white p-3 rounded-xl shadow-sm border border-gray-200">
          <span className="text-sm font-bold text-blue-900">📅 稽古日:</span>
          <input type="date" value={targetDate || ''} onChange={e => setTargetDate(e.target.value)} className="flex-1 text-sm font-bold bg-gray-50 border border-gray-300 rounded-md px-3 py-1.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          {isLoadingDate && <span className="text-[11px] text-blue-600 animate-pulse font-bold">読込中...</span>}
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 space-y-4">
          <div className="flex justify-between items-center">
            <label className="text-xs font-bold text-gray-600">疲労度</label>
            {renderStars(fatigue, setFatigue)}
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-gray-100">
            <label className="text-xs font-bold text-gray-600">睡眠の質</label>
            {renderStars(sleep, setSleep)}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-black text-blue-950 flex items-center gap-2 border-b-2 border-blue-100 pb-2"><span className="text-lg">🥋</span> 稽古した形</h3>
          {safePracticedKatas.map((pk, idx) => {
            if (!pk) return null;
            const isMemoOpen = safeOpenMemoIds.includes(pk.id);
            const hasMemo = typeof pk.memo === 'string' && pk.memo.trim() !== '';
            const totalPart = (Number(pk.partFront)||0) + (Number(pk.partMid)||0) + (Number(pk.partBack)||0);
            const isUnselected = !pk.name || pk.name.trim() === '';
            const selectedInOtherCards = safePracticedKatas
              .filter(other => other && other.id !== pk.id && other.name)
              .map(other => other.name);

            return (
              <div
                key={pk.id}
                ref={idx === safePracticedKatas.length - 1 ? newKataCardRef : null}
                className={`p-4 rounded-2xl shadow-sm relative transition-colors ${
                  isUnselected
                    ? 'bg-blue-50/40 border-2 border-dashed border-blue-300'
                    : 'bg-white border border-gray-200'
                }`}
              >
                {addingKataForId !== pk.id ? (
                  <div className="flex items-center gap-2 mb-3">
                    <select
                      value={pk.name || ''}
                      onChange={(e) => handlePracticedKataChange(pk.id, 'name', e.target.value)}
                      className={`flex-1 border-2 p-2.5 rounded-xl text-sm font-bold focus:outline-none focus:border-blue-400 ${
                        isUnselected
                          ? 'border-blue-300 bg-white text-gray-400'
                          : 'border-gray-200 bg-gray-50 text-gray-900'
                      }`}
                    >
                      <option value="">形名を選択してください</option>
                      {safeKataList.map(kata => {
                        const isAlreadySelected = selectedInOtherCards.includes(kata);
                        return (
                          <option key={kata} value={kata} disabled={isAlreadySelected}>
                            {isAlreadySelected ? `${kata}（選択済）` : kata}
                          </option>
                        );
                      })}
                      <option disabled>──────────</option>
                      <option value="add_new">＋ リストにない形を追加...</option>
                    </select>
                    {safePracticedKatas.length > 1 && (
                      <button type="button" onClick={() => handleRemovePracticedKata(pk.id)} className="p-2.5 bg-red-50 text-red-500 rounded-xl hover:bg-red-100 font-bold">✖</button>
                    )}
                  </div>
                ) : (
                  <div className="flex gap-2 mb-3">
                    <input type="text" placeholder="新しい形名" value={newKataName || ''} onChange={(e) => setNewKataName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submitNewKataName(pk.id); }} className="w-2/3 border-2 border-blue-400 p-2.5 rounded-xl text-sm bg-white font-bold" autoFocus />
                    <button type="button" onClick={() => submitNewKataName(pk.id)} className="w-1/3 bg-blue-900 text-white font-bold rounded-xl text-sm shadow-sm">決定</button>
                  </div>
                )}

                <div className="space-y-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
                  <div>
                    <div className="flex justify-between items-center mb-1.5">
                      <label className="text-xs font-bold text-gray-600">部分反復</label>
                      <span className="text-[11px] font-bold text-blue-700 bg-blue-100 px-2.5 py-0.5 rounded-full">部分計: {totalPart}回</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {renderRightStackCounter(pk.id, 'partFront', '前半')}
                      {renderRightStackCounter(pk.id, 'partMid', '中盤')}
                      {renderRightStackCounter(pk.id, 'partBack', '後半')}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-gray-200">
                    <div className="flex justify-between items-center mb-1.5">
                      <label className="text-xs font-bold text-gray-600">通し稽古</label>
                      <span className="text-[11px] font-bold text-blue-900 bg-blue-100 px-2.5 py-0.5 rounded-full">通し計: {pk.full || 0}回</span>
                    </div>
                    <div className="w-full">{renderRightStackCounter(pk.id, 'full', '通し')}</div>
                  </div>
                </div>

                <div className="mt-4">
                  <button type="button" onClick={() => toggleMemo(pk.id)} className={`w-full text-xs font-bold px-3 py-2.5 rounded-xl transition-colors flex justify-between items-center ${hasMemo ? 'text-blue-900 bg-blue-100 border border-blue-200' : 'text-gray-600 bg-gray-100 hover:bg-gray-200'}`}>
                    <span>{isMemoOpen ? '▲ メモを閉じる' : `▼ ${pk.name || ''} の技術メモ${hasMemo ? ' (記入済)' : 'を追加'}`}</span>
                    {!isMemoOpen && hasMemo && <span className="text-blue-600">📝</span>}
                  </button>
                  {isMemoOpen && (
                    <textarea 
                      value={pk.memo || ''} 
                      onChange={e => handlePracticedKataChange(pk.id, 'memo', e.target.value)}
                      placeholder="本日の身体感覚や反省点..." 
                      className="w-full mt-2 border-2 border-blue-200 p-3 rounded-xl text-sm leading-relaxed bg-white resize-none focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" 
                      rows={4}
                    />
                  )}
                </div>
              </div>
            );
          })}
          <button type="button" onClick={handleAddPracticedKata} className="w-full border-2 border-dashed border-blue-300 text-blue-700 font-bold py-3.5 rounded-2xl bg-blue-50/50 hover:bg-blue-100 transition-colors">
            ＋ 別の形も追加する
          </button>
        </div>
      </div>

      <div className="px-4 pb-6 space-y-4 border-t-2 border-gray-200 pt-6">
        <h3 className="font-black text-blue-950 flex items-center gap-2 border-b-2 border-blue-100 pb-2"><span className="text-lg">💭</span> 意識・主観メモ</h3>
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200">
          <div className="flex justify-between items-end mb-3">
            <label className="text-sm font-bold text-gray-800">本日の意識づけテーマ</label>
            <span className="text-[10px] text-gray-500">タップでセット</span>
          </div>
          <div className="flex flex-col gap-2">
            {safeThemeList.map((theme, index) => {
              if (typeof theme !== 'string') return null;
              const isActive = safeActiveThemes.includes(theme);
              const isEditing = editingThemeIndex === index;
              if (isEditing) {
                return (
                  <div key={index} className="flex gap-1 items-center bg-blue-50 p-1.5 rounded-lg border border-blue-400">
                    <input type="text" value={editThemeText || ''} onChange={e => setEditThemeText(e.target.value)} className="flex-1 text-sm p-2 border rounded-md bg-white font-bold" autoFocus />
                    <button type="button" onClick={() => handleSaveEditTheme(index)} className="bg-blue-900 text-white text-xs px-3 py-2 rounded-md font-bold">保存</button>
                    <button type="button" onClick={() => setEditingThemeIndex(null)} className="bg-gray-300 text-gray-700 text-xs px-2 py-2 rounded-md">戻る</button>
                  </div>
                );
              }
              return (
                <div key={theme} className="flex items-stretch w-full rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                  <button type="button" onClick={() => toggleTheme(theme)} className={`flex-1 text-left text-sm font-bold px-3 py-3.5 transition-colors ${isActive ? 'bg-blue-100 text-blue-950 border-l-4 border-blue-600' : 'bg-white text-gray-600 border-l-4 border-transparent'}`}>
                    <span className="mr-2">{isActive ? '☑' : '☐'}</span> {theme}
                  </button>
                  <button type="button" onClick={() => handleStartEditTheme(index, theme)} className="px-3 bg-gray-100 text-gray-400 hover:text-blue-600 border-l border-gray-200 text-sm">✏️</button>
                  <button type="button" onClick={() => handleRemoveTheme(theme)} className="px-3 bg-gray-100 text-gray-300 hover:text-red-500 border-l border-gray-200 text-sm font-bold">✖</button>
                </div>
              );
            })}
            {!isAddingTheme ? (
              <button type="button" onClick={() => setIsAddingTheme(true)} className="w-full bg-white border-2 border-dashed border-gray-300 text-gray-500 text-sm font-bold py-3 rounded-xl mt-2 hover:bg-gray-50">＋ 新しい意識テーマを追加</button>
            ) : (
              <div className="flex items-center gap-2 mt-2">
                <textarea value={newThemeName || ''} onChange={(e) => setNewThemeName(e.target.value)} className="flex-1 border-2 border-blue-400 text-sm p-2 rounded-xl shadow-inner font-bold" placeholder="例：四股立ちでのタメ" rows="2" autoFocus />
                <div className="flex flex-col gap-1">
                  <button type="button" onClick={handleAddTheme} className="bg-blue-900 text-white text-xs font-bold px-3 py-2 rounded-lg">追加</button>
                  <button type="button" onClick={() => setIsAddingTheme(false)} className="bg-gray-200 text-gray-600 text-xs font-bold px-3 py-2 rounded-lg">戻る</button>
                </div>
              </div>
            )}
          </div>
          
          <div className="pt-4 mt-4 border-t border-gray-100">
            <label className="block text-sm font-bold text-gray-800 mb-2">主観メモ (Good Feeling Log)</label>
            <textarea value={goodFeelingLog || ''} onChange={e => setGoodFeelingLog(e.target.value)} className="w-full border-2 border-gray-200 p-3 rounded-xl text-sm leading-relaxed bg-gray-50 resize-none focus:bg-white focus:border-blue-400" placeholder="稽古全体を通しての重心・感覚ログ..." rows={4} />
          </div>
        </div>
      </div>

      <div className="px-4 pb-6 space-y-4 border-t-2 border-gray-200 pt-6">
        <h3 className="font-black text-blue-950 flex items-center gap-2 border-b-2 border-blue-100 pb-2"><span className="text-lg">🔍</span> 分析・提出</h3>
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200 space-y-5">
          <div>
            <label className="block text-sm font-bold text-gray-800 mb-2">🎥 演武の動画</label>
            {safeVideoFiles.length > 0 && (
              <div className="mb-3 space-y-2">
                {safeVideoFiles.map((fileName, index) => {
                  if (typeof fileName !== 'string') return null;
                  return (
                    <div key={index} className="flex justify-between items-center bg-blue-50 border border-blue-100 p-3 rounded-xl text-sm">
                      <span className="text-blue-900 font-bold truncate">🎬 {fileName}</span>
                      <button type="button" onClick={() => setVideoFiles(prev => (Array.isArray(prev) ? prev : []).filter((_, i) => i !== index))} className="text-red-500 font-black px-2">✕</button>
                    </div>
                  );
                })}
              </div>
            )}
            <label className="flex flex-col items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 text-blue-600 font-bold py-5 rounded-xl text-sm cursor-pointer hover:bg-blue-50 transition-colors">
              <span className="text-2xl mb-1">📁</span>
              <span>スマホから動画を選択</span>
              <input type="file" accept="video/*" multiple className="hidden" onChange={handleFileSelect} />
            </label>
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-800 mb-2">動画の自己分析（主観とのズレ）</label>
            <textarea value={selfAnalysis || ''} onChange={e => setSelfAnalysis(e.target.value)} className="w-full border-2 border-gray-200 p-3 rounded-xl text-sm leading-relaxed bg-gray-50 resize-none focus:bg-white focus:border-blue-400" placeholder="動画で見ると..." rows={4} />
          </div>
          <div>
            <label className="block text-sm font-bold text-gray-800 mb-2 text-red-600">🔥 次回への修正点（課題）</label>
            <textarea value={nextAction || ''} onChange={e => setNextAction(e.target.value)} className="w-full border-2 border-red-200 p-3 rounded-xl text-sm leading-relaxed bg-red-50 resize-none focus:bg-white focus:border-red-400" placeholder="次回はここを直す..." rows={4} />
          </div>
          
          <div className="pt-4 border-t border-gray-100">
            <label className="block text-sm font-bold text-gray-800 mb-2">📤 提出先（添削依頼）</label>
            <select value={submissionTarget || ''} onChange={e => setSubmissionTarget(e.target.value)} className="w-full border-2 border-gray-200 p-3 rounded-xl text-sm bg-gray-50 font-bold text-gray-900 focus:outline-none focus:border-blue-400 mb-3">
              <option value="道場・先生へ提出">道場・先生へ提出</option>
              <option value="福井県強化チームへ提出">福井県強化チームへ提出</option>
            </select>
            <button type="button" disabled={isSaving} onClick={() => handleSaveToFirestore(true)} className="w-full bg-orange-500 hover:bg-orange-400 text-white font-black py-3.5 rounded-xl text-sm shadow-md active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center gap-2">
              <span className="text-lg">📨</span> {submissionTarget} に送信する
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // === 💡 ナレッジ画面 ===
  const renderKnowledge = () => (
    <div className="p-4 space-y-6">
      <div className="bg-white border-2 border-indigo-100 p-5 rounded-2xl shadow-md">
        <div className="flex justify-between items-center mb-4 border-b border-indigo-50 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-xl">📚</span>
            <h2 className="text-base font-black text-indigo-950">形の打ち方要点マスター</h2>
          </div>
          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200">個人専用</span>
        </div>
        <p className="text-xs text-gray-500 mb-4 font-medium leading-relaxed">
          形の全体的なポイントや、自分なりの教科書をここに蓄積します。稽古時の「💡要点」ボタンからいつでも振り返れます。
        </p>
        <select value={selectedGuideKata || ''} onChange={(e) => handleSelectGuideKata(e.target.value)} className="w-full border-2 border-indigo-200 p-3 rounded-xl text-sm bg-indigo-50 font-black text-indigo-950 shadow-sm mb-4 focus:outline-none focus:border-indigo-400">
          {(safeKataList.length > 0 ? safeKataList : ['クルルンファ']).map(kata => <option key={kata} value={kata}>{kata}</option>)}
        </select>
        <textarea value={currentGuideText || ''} onChange={e => setCurrentGuideText(e.target.value)} className="w-full border-2 border-indigo-100 p-4 rounded-xl text-sm leading-relaxed bg-white resize-none focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-50 text-gray-800 font-medium" placeholder={`【${selectedGuideKata}】の立ち方、呼吸、重心移動、技の極めなどのポイントを記録...`} rows={8} />
        <div className="flex justify-end mt-4">
          <button type="button" disabled={isSavingGuide} onClick={handleSaveKataGuide} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 px-6 rounded-xl shadow-md active:scale-95 transition-transform disabled:opacity-50 flex gap-2 items-center text-sm">
            <span>💾</span> {isSavingGuide ? "保存中..." : "要点を更新"}
          </button>
        </div>
      </div>
    </div>
  );

  // === 📊 履歴・分析画面 ===
  const renderHistory = () => {
    const getAggregatedData = () => {
      const today = new Date();
      const filteredLogs = safeAllPastLogs.filter(log => {
        if (!log) return false;
        const logDateStr = log.date || log.id;
        if (!logDateStr || typeof logDateStr !== 'string') return false;
        if (periodType === 'week') {
          const startDate = new Date(); startDate.setDate(today.getDate() - 7);
          return logDateStr >= startDate.toISOString().slice(0, 10);
        }
        if (periodType === 'month') return logDateStr.startsWith(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`);
        if (periodType === 'year') return logDateStr.startsWith(`${selectedYear}-`);
        return true;
      });

      const summary = {};
      let grandTotal = 0;
      filteredLogs.forEach(log => {
        if (log.practicedKatas && Array.isArray(log.practicedKatas)) {
          log.practicedKatas.forEach(pk => {
            if (!pk) return;
            const kataName = pk.name || '不明な形';
            const partCount = (Number(pk.partFront)||0) + (Number(pk.partMid)||0) + (Number(pk.partBack)||0);
            const fullCount = Number(pk.full) || 0;
            const total = partCount + fullCount;
            if (!summary[kataName]) summary[kataName] = { name: kataName, partCount: 0, fullCount: 0, total: 0 };
            summary[kataName].partCount += partCount;
            summary[kataName].fullCount += fullCount;
            summary[kataName].total += total;
            grandTotal += total;
          });
        }
      });
      const list = Object.values(summary).sort((a, b) => b.total - a.total);
      const maxTotal = list.length > 0 ? Math.max(...list.map(item => item.total)) : 1;
      return { list, grandTotal, activeDays: filteredLogs.length, maxTotal: maxTotal > 0 ? maxTotal : 1 };
    };

    const aggregated = getAggregatedData();

    return (
      <div className="p-4 space-y-4">
        <div className="flex bg-white p-1.5 rounded-xl mb-4 text-[10px] font-bold shadow-sm border border-gray-200 gap-1 relative z-10">
          <button onClick={() => setHistoryView('calendar')} className={`flex-1 py-2.5 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${historyView==='calendar'?'bg-blue-50 text-blue-900 shadow-sm border border-blue-100':'text-gray-500 hover:bg-gray-50'}`}><span className="text-base">📅</span></button>
          <button onClick={() => setHistoryView('list')} className={`flex-1 py-2.5 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${historyView==='list'?'bg-blue-50 text-blue-900 shadow-sm border border-blue-100':'text-gray-500 hover:bg-gray-50'}`}><span className="text-base">🗓️</span></button>
          <button onClick={() => setHistoryView('chart')} className={`flex-1 py-2.5 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${historyView==='chart'?'bg-blue-50 text-blue-900 shadow-sm border border-blue-100':'text-gray-500 hover:bg-gray-50'}`}><span className="text-base">📊</span></button>
          <button onClick={() => setHistoryView('memo')} className={`flex-1 py-2.5 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${historyView==='memo'?'bg-blue-50 text-blue-900 shadow-sm border border-blue-100':'text-gray-500 hover:bg-gray-50'}`}><span className="text-base">📝</span></button>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-200 min-h-[500px]">
          {historyView === 'calendar' && (
            <div className="space-y-4">
              <h3 className="font-black text-blue-950 text-center mb-2">稽古カレンダー</h3>
              {renderCalendar(calYear, calMonth, setCalYear, setCalMonth, (date) => {
                setTargetDate(date); setActiveBottomTab('record');
              })}
              <div className="text-[10px] text-gray-500 text-center mt-4 flex justify-center items-center gap-1.5 bg-gray-50 py-2 rounded-lg border border-gray-100">
                <span className="w-2 h-2 rounded-full bg-blue-600 inline-block shadow-sm"></span> は稽古記録日（タップで編集）
              </div>
            </div>
          )}

          {historyView === 'list' && (
            <div className="space-y-3">
              <h3 className="font-black text-blue-950 mb-3 pl-1">過去ログ一覧</h3>
              {safeAllPastLogs.length === 0 ? <div className="text-center py-10 text-gray-400 text-xs bg-gray-50 rounded-xl border border-dashed">記録がありません</div> : (
                safeAllPastLogs.map((log) => {
                  if (!log) return null;
                  const logDate = log.date || log.id;
                  return (
                    <div key={log.id} className="border border-gray-200 rounded-xl p-4 text-xs bg-white shadow-sm hover:border-blue-300 transition-colors">
                      <div className="flex justify-between items-center mb-3 pb-2 border-b border-gray-100">
                        <span className="font-black text-blue-950 text-sm tracking-wide">{logDate}</span>
                        <button onClick={() => { setTargetDate(logDate); setActiveBottomTab('record'); }} className="bg-blue-50 hover:bg-blue-100 text-blue-800 px-3 py-1.5 rounded-lg text-[10px] font-bold border border-blue-200 transition-colors">詳細・編集</button>
                      </div>
                      <div className="space-y-1.5 mb-3">
                        {(log.practicedKatas || []).map((pk, idx) => {
                          if (!pk) return null;
                          return (
                            <div key={idx} className="flex justify-between items-center text-gray-800 bg-gray-50 px-2.5 py-1.5 rounded-lg border border-gray-100">
                              <span className="font-bold">{pk.name}</span>
                              <span className="text-[10px] text-gray-600">通し <span className="font-black text-blue-900 text-xs">{pk.full || 0}</span> / 部分 <span className="font-black text-sky-700 text-xs">{(Number(pk.partFront)||0)+(Number(pk.partMid)||0)+(Number(pk.partBack)||0)}</span></span>
                            </div>
                          );
                        })}
                      </div>
                      {log.goodFeelingLog && typeof log.goodFeelingLog === 'string' && <p className="text-gray-700 bg-orange-50 p-2.5 rounded-lg border border-orange-100 text-[11px] leading-relaxed font-medium">💭 {log.goodFeelingLog}</p>}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {historyView === 'chart' && (
            <div className="space-y-5">
              <h3 className="font-black text-blue-950 text-center mb-1">練習量グラフ分析</h3>
              <div className="flex justify-center gap-2 border-b border-gray-100 pb-4">
                {[{ key: 'week', label: '1週間' }, { key: 'month', label: '月別' }, { key: 'year', label: '年別' }].map(p => (
                  <button key={p.key} onClick={() => setPeriodType(p.key)} className={`text-xs font-bold px-4 py-2 rounded-xl transition-all ${periodType === p.key ? 'bg-blue-900 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{p.label}</button>
                ))}
              </div>
              {periodType !== 'week' && (
                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 flex justify-center items-center gap-2">
                  <span className="text-xs font-bold text-gray-600">対象:</span>
                  <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} className="bg-white border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold text-blue-950 focus:outline-none">{[currentYear, currentYear-1, currentYear-2].map(y => <option key={y} value={y}>{y}年</option>)}</select>
                  {periodType === 'month' && <select value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))} className="bg-white border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-bold text-blue-950 focus:outline-none">{Array.from({ length: 12 }, (_, i) => i+1).map(m => <option key={m} value={m}>{m}月</option>)}</select>}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 rounded-2xl border border-blue-100 shadow-sm">
                <div className="text-center border-r border-blue-200/50">
                  <span className="block text-[10px] text-gray-500 font-bold mb-1">稽古日数</span>
                  <span className="text-2xl font-black text-blue-950">{aggregated.activeDays} <span className="text-xs font-normal">日</span></span>
                </div>
                <div className="text-center">
                  <span className="block text-[10px] text-gray-500 font-bold mb-1">総練習回数</span>
                  <span className="text-2xl font-black text-blue-950">{aggregated.grandTotal} <span className="text-xs font-normal">回</span></span>
                </div>
              </div>
              <div>
                <div className="flex justify-between items-end mb-3 pl-1">
                  <span className="text-xs font-bold text-gray-800">形別の練習回数ランキング</span>
                  <div className="flex items-center gap-2 text-[9px] text-gray-500 font-bold"><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded bg-blue-900"></span>通し</span><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded bg-sky-400"></span>部分</span></div>
                </div>
                {aggregated.list.length === 0 ? <div className="text-center py-8 text-gray-400 text-xs bg-gray-50 rounded-xl border border-dashed">記録がありません</div> : (
                  <div className="space-y-4 bg-white p-1 rounded-xl">
                    {aggregated.list.map(item => {
                      const totalWidth = Math.min(100, Math.round((item.total / aggregated.maxTotal) * 100));
                      const fullRatio = item.total > 0 ? (item.fullCount / item.total) * 100 : 0;
                      return (
                        <div key={item.name} className="space-y-1.5">
                          <div className="flex justify-between text-xs font-bold">
                            <span className="text-gray-800">{item.name}</span>
                            <span className="text-blue-950">{item.total}回 <span className="text-[9px] text-gray-400 font-normal">（通し{item.fullCount} / 部分{item.partCount}）</span></span>
                          </div>
                          <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden flex"><div style={{ width: `${totalWidth}%` }} className="h-full flex rounded-full overflow-hidden transition-all duration-700 ease-out"><div style={{ width: `${fullRatio}%` }} className="h-full bg-blue-900"/><div style={{ width: `${100-fullRatio}%` }} className="h-full bg-sky-400"/></div></div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {historyView === 'memo' && (
            <div className="space-y-5">
              <h3 className="font-black text-blue-950 mb-1 pl-1 text-center">形別 過去メモ</h3>
              <div className="bg-blue-50 p-3.5 rounded-xl border border-blue-100 shadow-sm">
                <select value={timelineKata || ''} onChange={e => setTimelineKata(e.target.value)} className="w-full bg-white border border-blue-200 rounded-lg px-3 py-2 text-sm font-black text-blue-950 focus:outline-none shadow-sm">
                  {safeKataList.map(kata => <option key={kata} value={kata}>{kata}</option>)}
                </select>
              </div>
              <div className="space-y-4 pl-1">
                {safeAllPastLogs.filter(log => log && log.practicedKatas && Array.isArray(log.practicedKatas) && log.practicedKatas.some(pk => pk && pk.name === timelineKata && typeof pk.memo === 'string' && pk.memo.trim() !== '')).length === 0 ? <div className="text-center py-12 text-gray-400 text-xs bg-gray-50 rounded-xl border border-dashed">「{timelineKata}」のメモ記録はありません</div> : (
                  safeAllPastLogs.map(log => {
                    if (!log || !log.practicedKatas || !Array.isArray(log.practicedKatas)) return null;
                    const targetPk = log.practicedKatas.find(pk => pk && pk.name === timelineKata && typeof pk.memo === 'string' && pk.memo.trim() !== '');
                    if (!targetPk) return null;
                    return (
                      <div key={log.id} className="relative pl-5 border-l-2 border-blue-200 py-1">
                        <div className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-blue-500 ring-4 ring-white"></div>
                        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-sm">
                          <div className="flex justify-between items-end mb-2 border-b border-gray-50 pb-2">
                            <span className="font-black text-blue-950 text-sm tracking-wide">{log.date || log.id}</span>
                            <span className="text-[10px] text-gray-500 font-medium">通し <span className="font-bold text-blue-900">{targetPk.full}</span> 回 / 部分 <span className="font-bold text-sky-700">{(Number(targetPk.partFront)||0)+(Number(targetPk.partMid)||0)+(Number(targetPk.partBack)||0)}</span> 回</span>
                          </div>
                          <p className="text-gray-700 text-xs leading-relaxed whitespace-pre-wrap font-medium">{targetPk.memo}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (authLoading) return <div className="min-h-[100dvh] bg-gray-100 flex items-center justify-center"><p className="text-blue-900 font-bold text-sm animate-pulse">読み込み中...</p></div>;

  if (!currentUser) {
    return (
      <div className="min-h-[100dvh] bg-slate-900 flex flex-col justify-center items-center p-6 text-white relative">
        {needRefresh && (
          <div className="fixed top-4 z-50 w-11/12 max-w-sm bg-blue-950 text-white p-4 rounded-2xl shadow-2xl border-2 border-blue-400 flex justify-between items-center">
            <div><p className="font-black text-xs text-yellow-300">✨ 最新アップデートあり</p></div>
            <button onClick={() => updateServiceWorker(true)} className="bg-blue-500 font-black text-xs px-4 py-2 rounded-xl shadow-md">更新</button>
          </div>
        )}
        <div className="max-w-sm w-full bg-slate-800 p-8 rounded-3xl shadow-2xl text-center border border-slate-700">
          <div className="text-6xl mb-4">🥋</div>
          <h1 className="text-2xl font-black mb-2 tracking-wider">空手道 稽古記録</h1>
          <p className="text-xs text-slate-400 mb-8 leading-relaxed font-medium">日々の形反復・通し稽古ログと身体感覚の蓄積</p>
          {loginError && <div className="bg-red-950/80 border border-red-500/50 text-red-200 text-xs p-3 rounded-xl mb-4 text-left font-bold">⚠️ {loginError}</div>}
          <button onClick={handleLogin} className="w-full bg-white text-slate-900 font-black py-4 px-4 rounded-2xl shadow-lg active:scale-95 transition-transform text-sm mb-4 flex items-center justify-center gap-3">
            <svg className="w-5 h-5" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>
            Googleでログイン
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-100 h-[100dvh] w-full flex justify-center overflow-hidden">
      {needRefresh && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-11/12 max-w-sm bg-blue-950 text-white p-3 rounded-2xl shadow-2xl border-2 border-blue-400 flex items-center justify-between">
          <div className="pl-1"><p className="font-black text-xs text-yellow-300">✨ 最新アップデート</p></div>
          <button onClick={() => updateServiceWorker(true)} className="bg-blue-500 hover:bg-blue-400 active:scale-95 text-white font-black text-xs px-4 py-2 rounded-xl shadow-md transition-all">今すぐ更新</button>
        </div>
      )}

      <div className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col relative">
        <div className="shrink-0 bg-white text-blue-950 p-4 flex justify-between items-center z-10 shadow-[0_2px_10px_rgba(0,0,0,0.05)] border-b border-gray-100">
          <h1 className="font-black text-lg tracking-wider">🥋 稽古ログ</h1>
          <div className="flex items-center gap-2 bg-gray-50 px-2 py-1.5 rounded-full border border-gray-200">
            {currentUser.photoURL ? <img src={currentUser.photoURL} alt="User" className="w-6 h-6 rounded-full" /> : <span className="w-6 h-6 rounded-full bg-blue-700 flex items-center justify-center text-[10px] text-white font-bold">🥋</span>}
            <button type="button" onClick={handleLogout} className="text-[10px] text-gray-500 hover:text-gray-800 font-bold pr-1">ログアウト</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-gray-50/50 pb-8 relative">
          {activeBottomTab === 'home' && renderHome()}
          {activeBottomTab === 'record' && renderRecord()}
          {activeBottomTab === 'knowledge' && renderKnowledge()}
          {activeBottomTab === 'history' && renderHistory()}

          {/* 記録画面の右下に浮かぶ丸い「保存」ボタン */}
          {activeBottomTab === 'record' && (
            <button 
              type="button" 
              disabled={isSaving} 
              onClick={() => handleSaveToFirestore(false)} 
              className="fixed bottom-24 right-4 z-40 bg-blue-900 hover:bg-blue-800 text-white w-[64px] h-[64px] rounded-full shadow-[0_4px_15px_rgba(0,0,0,0.3)] active:scale-95 transition-all disabled:opacity-50 flex flex-col items-center justify-center border-2 border-white"
            >
              <span className="text-xl mb-0.5">💾</span>
              <span className="text-[9px] font-black tracking-widest">{isSaving ? "保存中" : "記録"}</span>
            </button>
          )}
        </div>

        <div className="shrink-0 bg-white border-t border-gray-200 flex z-50 pb-6 pt-1 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
          <button onClick={() => setActiveBottomTab('home')} className={`flex-1 py-2 flex flex-col items-center gap-1 transition-colors ${activeBottomTab === 'home' ? 'text-blue-900' : 'text-gray-400 hover:text-gray-600'}`}>
            <span className={`text-2xl ${activeBottomTab === 'home' ? 'scale-110 drop-shadow-sm' : ''} transition-transform`}>🏠</span>
            <span className="text-[10px] font-black">ホーム</span>
          </button>
          <button onClick={() => { setTargetDate(getTodayString()); setActiveBottomTab('record'); }} className={`flex-1 py-2 flex flex-col items-center gap-1 transition-colors ${activeBottomTab === 'record' ? 'text-blue-900' : 'text-gray-400 hover:text-gray-600'}`}>
            <span className={`text-2xl ${activeBottomTab === 'record' ? 'scale-110 drop-shadow-sm' : ''} transition-transform`}>📝</span>
            <span className="text-[10px] font-black">記録する</span>
          </button>
          <button onClick={() => setActiveBottomTab('knowledge')} className={`flex-1 py-2 flex flex-col items-center gap-1 transition-colors ${activeBottomTab === 'knowledge' ? 'text-blue-900' : 'text-gray-400 hover:text-gray-600'}`}>
            <span className={`text-2xl ${activeBottomTab === 'knowledge' ? 'scale-110 drop-shadow-sm' : ''} transition-transform`}>💡</span>
            <span className="text-[10px] font-black">ナレッジ</span>
          </button>
          <button onClick={() => setActiveBottomTab('history')} className={`flex-1 py-2 flex flex-col items-center gap-1 transition-colors ${activeBottomTab === 'history' ? 'text-blue-900' : 'text-gray-400 hover:text-gray-600'}`}>
            <span className={`text-2xl ${activeBottomTab === 'history' ? 'scale-110 drop-shadow-sm' : ''} transition-transform`}>📊</span>
            <span className="text-[10px] font-black">履歴</span>
          </button>
        </div>
      </div>
    </div>
  );
}