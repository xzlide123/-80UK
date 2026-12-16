import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import {
  BIG_NINE_80_PARTS,
  BikePartSpec,
  BikeSystemId,
  CAMERA_PRESETS,
  CameraFocus,
  CameraPreset,
  MAINTENANCE_ROUTINES,
  MaintenanceRoutine,
  MaintenanceStep,
  PartId,
} from './data/bigNine80Data';
import { BikeViewport3D, CameraCommand } from './components/BikeViewport3D';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { BottomControlDock } from './components/BottomControlDock';
import { DashboardSwitcher } from './components/DashboardSwitcher';
import { PartInspectorSheet } from './components/PartInspectorSheet';
import { MaintenanceGuideSheet } from './components/MaintenanceGuideSheet';
import { MemoryQuizPanel } from './components/MemoryQuizPanel';
import { ToolsTorqueModal } from './components/ToolsTorqueModal';
import { BikeStatusModal } from './components/BikeStatusModal';
import {
  addMaintenanceLogEntry,
  buildQuizQuestions,
  computeBikeSetupRecommendation,
  computeMaintenanceHealth,
  computeRoutineProgress,
  deleteMaintenanceLogEntry,
  gradeQuizAnswer,
  LastServiceKmMap,
  loadPersistedState,
  MaintenanceLogEntry,
  PersistedWorkshopState,
  resetRoutineSteps,
  savePersistedState,
  TerrainType,
  toggleMaintenanceStep,
} from './utils/bikeLogic';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { FrameColorwayId } from './three/proceduralTextures';
import {
  computeExplodeDetentStep,
  mechanicalAudio,
  MechanicalSfxType,
  parseTorqueNm,
} from './utils/mechanicalAudio';

export default function App() {
  const isOnline = useOnlineStatus();
  const [persisted, setPersisted] = useState<PersistedWorkshopState>(() => loadPersistedState());

  // Core workspace navigation
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('explore');
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [activeSystem, setActiveSystem] = useState<BikeSystemId>('all');
  const [selectedPartId, setSelectedPartId] = useState<PartId | null>(null);
  const [catalogOpen, setCatalogOpen] = useState<boolean>(false);
  const [showLeaderLines, setShowLeaderLines] = useState<boolean>(true);
  const [xrayMode, setXrayMode] = useState<boolean>(false);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [showPartLabels, setShowPartLabels] = useState<boolean>(false);
  const [colorwayId, setColorwayId] = useState<FrameColorwayId>('metallic_blue');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [dashboardOpen, setDashboardOpen] = useState<boolean>(false);
  const [torqueModalOpen, setTorqueModalOpen] = useState<boolean>(false);
  const [statusModalOpen, setStatusModalOpen] = useState<boolean>(false);
  const [lastSfx, setLastSfx] = useState<MechanicalSfxType | ''>('');

  // Keep Web Audio mechanical synthesizer synced with persisted sound preference
  useEffect(() => {
    mechanicalAudio.setEnabled(persisted.soundEnabled);
  }, [persisted.soundEnabled]);

  useEffect(() => {
    mechanicalAudio.setEventListener((type) => setLastSfx(type));
    return () => mechanicalAudio.setEventListener(null);
  }, []);

  const handleToggleSound = useCallback(() => {
    setPersisted((prev) => {
      const next = !prev.soundEnabled;
      mechanicalAudio.setEnabled(next);
      if (next) {
        mechanicalAudio.playToggleSwitch(true);
      }
      return { ...prev, soundEnabled: next };
    });
  }, []);

  const handleSimulateBoltTorque = useCallback(
    (torqueSpec: string, mode: 'tighten' | 'loosen' = 'tighten') => {
      mechanicalAudio.playBoltTorque(parseTorqueNm(torqueSpec), mode);
    },
    []
  );

  const handleChangeExplode = useCallback(
    (nextVal: number, isPreset = false) => {
      const clamped = Math.max(0, Math.min(1, nextVal));
      if (isPreset) {
        if (Math.abs(clamped - explodeAmount) > 0.03) {
          mechanicalAudio.playExplodeBurst(clamped > explodeAmount ? 'expand' : 'collapse');
        }
      } else {
        const detent = computeExplodeDetentStep(explodeAmount, clamped);
        if (detent.crossed) {
          mechanicalAudio.playExplodeDetent(detent.direction, detent.intensity);
        }
      }
      setExplodeAmount(clamped);
    },
    [explodeAmount]
  );

  const handleFreehubTick = useCallback(() => {
    mechanicalAudio.playFreehubTick();
  }, []);

  // Camera transition command counter
  const camSeqRef = useRef(0);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand | null>(null);
  const issueCameraFocus = useCallback((focus: CameraFocus) => {
    camSeqRef.current += 1;
    setCameraCommand({ id: camSeqRef.current, focus });
  }, []);

  // Maintenance workflow state
  const [activeRoutineId, setActiveRoutineId] = useState<MaintenanceRoutine['id']>('quick_wash');
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);

  // Quiz state
  const [quizSeed, setQuizSeed] = useState<number>(80);
  const quizQuestions = useMemo(
    () => buildQuizQuestions(BIG_NINE_80_PARTS, 8, quizSeed),
    [quizSeed]
  );
  const [quizIndex, setQuizIndex] = useState<number>(0);
  const [quizScore, setQuizScore] = useState<number>(0);
  const [quizAnsweredId, setQuizAnsweredId] = useState<PartId | null>(null);
  const [quizIsCorrect, setQuizIsCorrect] = useState<boolean | null>(null);
  const [quizFinished, setQuizFinished] = useState<boolean>(false);

  // Persist changes to localStorage
  useEffect(() => {
    savePersistedState(persisted);
  }, [persisted]);

  const maintenanceHealth = useMemo(
    () => computeMaintenanceHealth(persisted.odometerKm, persisted.lastServiceKm),
    [persisted.odometerKm, persisted.lastServiceKm]
  );
  const dueCount = useMemo(
    () => maintenanceHealth.filter((item) => item.status === 'due').length,
    [maintenanceHealth]
  );
  const hasDueMaintenance = dueCount > 0;

  const bikeSetup = useMemo(
    () => computeBikeSetupRecommendation(persisted.riderWeightKg, persisted.preferredTerrain),
    [persisted.riderWeightKg, persisted.preferredTerrain]
  );

  const activeRoutine = useMemo(
    () => MAINTENANCE_ROUTINES.find((r) => r.id === activeRoutineId) ?? MAINTENANCE_ROUTINES[0],
    [activeRoutineId]
  );

  const activeRoutineProgress = useMemo(
    () => computeRoutineProgress(activeRoutine, persisted.completedSteps),
    [activeRoutine, persisted.completedSteps]
  );

  const activeStep = activeRoutine.steps[Math.min(activeStepIndex, activeRoutine.steps.length - 1)];

  const selectedPart = useMemo(
    () => BIG_NINE_80_PARTS.find((p) => p.id === selectedPartId) ?? null,
    [selectedPartId]
  );

  // Sync 3D view to a maintenance step
  const syncMaintenanceStep3D = useCallback(
    (step: MaintenanceStep) => {
      setExplodeAmount(step.recommendedExplode);
      setActiveSystem('all');
      issueCameraFocus(step.cameraFocus);
    },
    [issueCameraFocus]
  );

  // Switch top-level tabs cleanly
  const handleChangeTab = useCallback(
    (tab: WorkspaceTab) => {
      setActiveTab(tab);
      setCatalogOpen(false);
      setDashboardOpen(false);
      if (tab === 'maintenance') {
        setSelectedPartId(null);
        setShowPartLabels(false);
        const step = activeRoutine.steps[Math.min(activeStepIndex, activeRoutine.steps.length - 1)];
        syncMaintenanceStep3D(step);
      } else if (tab === 'quiz') {
        setSelectedPartId(null);
        setShowPartLabels(false);
        setActiveSystem('all');
        setExplodeAmount(0.45);
        issueCameraFocus(CAMERA_PRESETS[0].focus);
      } else {
        issueCameraFocus(CAMERA_PRESETS[0].focus);
      }
    },
    [activeRoutine, activeStepIndex, issueCameraFocus, syncMaintenanceStep3D]
  );

  // Handle quiz answer submission (from tapping 3D model or quick-pick list)
  const handleQuizSubmit = useCallback(
    (partId: PartId) => {
      if (quizFinished || quizAnsweredId !== null) return;
      const q = quizQuestions[quizIndex];
      const result = gradeQuizAnswer(q, partId);
      setQuizAnsweredId(partId);
      setQuizIsCorrect(result.isCorrect);

      const targetSpec = BIG_NINE_80_PARTS.find((p) => p.id === q.targetPartId);
      if (targetSpec) {
        issueCameraFocus(targetSpec.cameraFocus);
      }

      if (result.isCorrect) {
        mechanicalAudio.playQuizFeedback(true);
        const nextScore = quizScore + 1;
        setQuizScore(nextScore);
        setPersisted((prev) => {
          const mastered = prev.masteredPartIds.includes(q.targetPartId)
            ? prev.masteredPartIds
            : [...prev.masteredPartIds, q.targetPartId];
          return {
            ...prev,
            masteredPartIds: mastered,
            bestQuizScore: Math.max(prev.bestQuizScore, nextScore),
          };
        });
      } else {
        mechanicalAudio.playQuizFeedback(false);
      }
    },
    [issueCameraFocus, quizAnsweredId, quizFinished, quizIndex, quizQuestions, quizScore]
  );

  const buildPartFocus = useCallback(
    (part: BikePartSpec, explodeVal: number): CameraFocus => {
      const [dx, dy, dz] = [
        part.explodeVector[0] * explodeVal,
        part.explodeVector[1] * explodeVal,
        part.explodeVector[2] * explodeVal,
      ];
      return {
        position: [
          part.cameraFocus.position[0] + dx,
          part.cameraFocus.position[1] + dy,
          part.cameraFocus.position[2] + dz,
        ],
        target: [
          part.cameraFocus.target[0] + dx,
          part.cameraFocus.target[1] + dy,
          part.cameraFocus.target[2] + dz,
        ],
      };
    },
    []
  );

  // Handle tap/click on 3D bike part
  const handleSelectPartFrom3D = useCallback(
    (partId: PartId | null) => {
      if (activeTab === 'quiz') {
        if (partId) handleQuizSubmit(partId);
        return;
      }
      if (activeTab === 'maintenance') {
        return;
      }
      setCatalogOpen(false);
      setSelectedPartId(partId);
      if (partId) {
        mechanicalAudio.playPartClick();
        const spec = BIG_NINE_80_PARTS.find((p) => p.id === partId);
        if (spec) {
          issueCameraFocus(buildPartFocus(spec, explodeAmount));
        }
      }
    },
    [activeTab, buildPartFocus, explodeAmount, handleQuizSubmit, issueCameraFocus]
  );

  const handleSelectPartFromCatalog = useCallback(
    (partId: PartId) => {
      setActiveTab('explore');
      setCatalogOpen(false);
      setSelectedPartId(partId);
      mechanicalAudio.playPartClick();
      const spec = BIG_NINE_80_PARTS.find((p) => p.id === partId);
      if (spec) {
        let nextExplode = explodeAmount;
        if (spec.id === 'bottom_bracket' || spec.id === 'headset') {
          nextExplode = Math.max(explodeAmount, 0.72);
          if (nextExplode > explodeAmount + 0.05) {
            mechanicalAudio.playExplodeBurst('expand');
          }
          setExplodeAmount(nextExplode);
        }
        issueCameraFocus(buildPartFocus(spec, nextExplode));
      }
    },
    [buildPartFocus, explodeAmount, issueCameraFocus]
  );

  const handleFocusPart3D = useCallback(
    (part: BikePartSpec) => {
      mechanicalAudio.playCameraServo();
      issueCameraFocus(buildPartFocus(part, explodeAmount));
    },
    [buildPartFocus, explodeAmount, issueCameraFocus]
  );

  const handleExplodePart3D = useCallback(
    (part: BikePartSpec) => {
      mechanicalAudio.playBoltTorque(parseTorqueNm(part.torqueSpec), 'loosen');
      window.setTimeout(() => mechanicalAudio.playExplodeBurst('expand'), 120);
      setExplodeAmount(0.85);
      setActiveSystem(part.system);
      issueCameraFocus(buildPartFocus(part, 0.85));
    },
    [buildPartFocus, issueCameraFocus]
  );

  const handleSelectRoutine = useCallback(
    (id: MaintenanceRoutine['id']) => {
      mechanicalAudio.playToggleSwitch(true);
      setActiveRoutineId(id);
      setActiveStepIndex(0);
      const nextRoutine = MAINTENANCE_ROUTINES.find((r) => r.id === id);
      if (nextRoutine?.steps[0]) {
        syncMaintenanceStep3D(nextRoutine.steps[0]);
      }
    },
    [syncMaintenanceStep3D]
  );

  const handleSelectStep = useCallback(
    (idx: number) => {
      mechanicalAudio.playCameraServo();
      setActiveStepIndex(idx);
      const step = activeRoutine.steps[idx];
      if (step) syncMaintenanceStep3D(step);
    },
    [activeRoutine, syncMaintenanceStep3D]
  );

  const handleToggleStepComplete = useCallback(
    (stepId: string) => {
      const step = MAINTENANCE_ROUTINES.flatMap((r) => r.steps).find((s) => s.id === stepId);
      const torqueNm = parseTorqueNm(step?.torque ?? '8 N·m');
      const willComplete = !persisted.completedSteps[stepId];
      mechanicalAudio.playBoltTorque(torqueNm, willComplete ? 'tighten' : 'loosen');
      setPersisted((prev) => toggleMaintenanceStep(prev, stepId));
    },
    [persisted.completedSteps]
  );

  const handleResetRoutine = useCallback((routine: MaintenanceRoutine) => {
    setPersisted((prev) => resetRoutineSteps(prev, routine));
    setActiveStepIndex(0);
  }, []);

  const handleChangeRiderSetup = useCallback((weightKg: number, terrain: TerrainType) => {
    setPersisted((prev) => ({
      ...prev,
      riderWeightKg: weightKg,
      preferredTerrain: terrain,
    }));
  }, []);

  const handleChangeOdometerKm = useCallback((km: number) => {
    setPersisted((prev) => ({
      ...prev,
      odometerKm: Math.max(0, Math.round(km)),
    }));
  }, []);

  const handleMarkServiceDone = useCallback((serviceId: keyof LastServiceKmMap) => {
    const labelMap: Record<keyof LastServiceKmMap, { cat: MaintenanceLogEntry['category']; title: string }> = {
      quickWash: { cat: 'quick_wash', title: '完成骑后快洗与12速链条上油' },
      drivetrainDeep: { cat: 'drivetrain_deep', title: '完成 Deore 1×12 传动深度拆洗' },
      chainCheck: { cat: 'full_overhaul', title: '完成12速链条磨损检查与全车复检' },
    };
    const meta = labelMap[serviceId];
    setPersisted((prev) =>
      addMaintenanceLogEntry(
        {
          ...prev,
          lastServiceKm: {
            ...prev.lastServiceKm,
            [serviceId]: prev.odometerKm,
          },
        },
        {
          dateIso: new Date().toISOString(),
          category: meta.cat,
          title: meta.title,
          odometerKm: prev.odometerKm,
        }
      )
    );
  }, []);

  const handleAddMaintenanceLog = useCallback((entry: Omit<MaintenanceLogEntry, 'id'>) => {
    setPersisted((prev) => addMaintenanceLogEntry(prev, entry));
  }, []);

  const handleDeleteMaintenanceLog = useCallback((id: string) => {
    setPersisted((prev) => deleteMaintenanceLogEntry(prev, id));
  }, []);

  const handleNextQuizQuestion = useCallback(() => {
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((i) => i + 1);
      setQuizAnsweredId(null);
      setQuizIsCorrect(null);
      issueCameraFocus(CAMERA_PRESETS[0].focus);
    }
  }, [issueCameraFocus, quizIndex, quizQuestions.length]);

  const handleRestartQuiz = useCallback(() => {
    setQuizSeed((s) => s + 17);
    setQuizIndex(0);
    setQuizScore(0);
    setQuizAnsweredId(null);
    setQuizIsCorrect(null);
    setQuizFinished(false);
    setExplodeAmount(0.45);
    issueCameraFocus(CAMERA_PRESETS[0].focus);
  }, [issueCameraFocus]);

  const handleSelectCameraPreset = useCallback(
    (preset: CameraPreset) => {
      mechanicalAudio.playCameraServo();
      issueCameraFocus(preset.focus);
    },
    [issueCameraFocus]
  );

  const highlightedPartIds = useMemo<PartId[]>(() => {
    if (activeTab === 'maintenance' && activeStep) {
      return activeStep.focusParts;
    }
    return [];
  }, [activeStep, activeTab]);

  const quizVisualState = useMemo(
    () => ({
      active: activeTab === 'quiz' && !quizFinished,
      feedbackPartId: quizAnsweredId,
      feedbackCorrect: quizIsCorrect,
      revealTargetId:
        activeTab === 'quiz' && quizAnsweredId !== null
          ? quizQuestions[quizIndex]?.targetPartId ?? null
          : null,
    }),
    [activeTab, quizAnsweredId, quizFinished, quizIndex, quizIsCorrect, quizQuestions]
  );

  const activeRoutineShortName =
    activeRoutine.id === 'quick_wash'
      ? '骑后快洗'
      : activeRoutine.id === 'drivetrain_deep'
      ? '传动深洗'
      : '全车大保';

  return (
    <div
      data-sound-enabled={persisted.soundEnabled ? '1' : '0'}
      data-last-sfx={lastSfx}
      className="relative h-full w-full overflow-hidden bg-[#E8EDF3]"
    >
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <main className="h-full w-full">
        <BikeViewport3D
          explodeAmount={explodeAmount}
          activeSystem={activeSystem}
          selectedPartId={selectedPartId}
          highlightedPartIds={highlightedPartIds}
          showLeaderLines={showLeaderLines}
          xrayMode={xrayMode}
          isSpinning={isSpinning}
          showPartLabels={showPartLabels}
          colorwayId={colorwayId}
          cameraCommand={cameraCommand}
          quizState={quizVisualState}
          onSelectPart={handleSelectPartFrom3D}
          onFreehubTick={handleFreehubTick}
        />
      </main>

      {/* Minimalist Floating Frosted-Glass Top Bar */}
      <TopBar
        lastMaintenanceAt={persisted.lastMaintenanceAt}
        soundEnabled={persisted.soundEnabled}
        onToggleSound={handleToggleSound}
        onOpenTorqueRef={() => {
          mechanicalAudio.playToggleSwitch(true);
          setTorqueModalOpen(true);
        }}
        onOpenCatalog={() => {
          mechanicalAudio.playToggleSwitch(true);
          setActiveTab('explore');
          setCatalogOpen(true);
        }}
      />

      {/* Offline Workshop Notice */}
      {!isOnline && (
        <div
          role="status"
          className="glass-card fixed top-20 right-4 z-40 flex items-center gap-1.5 rounded-2xl border-amber-300/80 px-3 py-1.5 text-xs font-medium text-amber-900"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>离线模式 · 本地缓存正常运行</span>
        </div>
      )}

      {/* Explore Mode: Selected Part Detail / 14-Part Catalog Drawer */}
      {activeTab === 'explore' && (
        <PartInspectorSheet
          selectedPart={selectedPart}
          catalogOpen={catalogOpen}
          dockCollapsed={dockCollapsed}
          masteredPartIds={persisted.masteredPartIds}
          onSelectPart={handleSelectPartFromCatalog}
          onFocusPart3D={handleFocusPart3D}
          onExplodePart3D={handleExplodePart3D}
          onSimulateBoltTorque={handleSimulateBoltTorque}
          onClose={() => {
            setSelectedPartId(null);
            setCatalogOpen(false);
          }}
          onOpenCatalog={() => setCatalogOpen(true)}
        />
      )}

      {/* Maintenance Guide Mode */}
      {activeTab === 'maintenance' && (
        <MaintenanceGuideSheet
          activeRoutineId={activeRoutineId}
          activeStepIndex={activeStepIndex}
          completedSteps={persisted.completedSteps}
          completedStepTimestamps={persisted.completedStepTimestamps}
          lastMaintenanceAt={persisted.lastMaintenanceAt}
          onSelectRoutine={handleSelectRoutine}
          onSelectStep={handleSelectStep}
          onToggleStepComplete={handleToggleStepComplete}
          onResetRoutine={handleResetRoutine}
          onSyncStep3D={syncMaintenanceStep3D}
        />
      )}

      {/* Memory Quiz Mode */}
      {activeTab === 'quiz' && (
        <MemoryQuizPanel
          questions={quizQuestions}
          currentIndex={quizIndex}
          score={quizScore}
          bestScore={persisted.bestQuizScore}
          answeredPartId={quizAnsweredId}
          isCorrect={quizIsCorrect}
          isFinished={quizFinished}
          onSubmitAnswer={handleQuizSubmit}
          onNextQuestion={handleNextQuizQuestion}
          onRestartQuiz={handleRestartQuiz}
        />
      )}

      {/* Cycling Cockpit Dashboard Card Switcher */}
      <DashboardSwitcher
        open={dashboardOpen}
        activeTab={activeTab}
        explodePct={Math.round(explodeAmount * 100)}
        xrayMode={xrayMode}
        routineCompleted={activeRoutineProgress.completedCount}
        routineTotal={activeRoutineProgress.totalCount}
        routineName={activeRoutineShortName}
        lastMaintenanceAt={persisted.lastMaintenanceAt}
        bestQuizScore={persisted.bestQuizScore}
        masteredCount={persisted.masteredPartIds.length}
        frontPsi={bikeSetup.frontPsi}
        rearPsi={bikeSetup.rearPsi}
        odometerKm={persisted.odometerKm}
        dueCount={dueCount}
        soundEnabled={persisted.soundEnabled}
        onToggleSound={handleToggleSound}
        onSelectTab={(tab) => {
          mechanicalAudio.playToggleSwitch(true);
          handleChangeTab(tab);
        }}
        onOpenBikeStatus={() => {
          mechanicalAudio.playToggleSwitch(true);
          setStatusModalOpen(true);
        }}
        onOpenCatalog={() => {
          mechanicalAudio.playToggleSwitch(true);
          setActiveTab('explore');
          setCatalogOpen(true);
        }}
        onOpenTorque={() => {
          mechanicalAudio.playToggleSwitch(true);
          setTorqueModalOpen(true);
        }}
        onClose={() => setDashboardOpen(false)}
      />

      {/* Unified Floating Frosted-Glass Bottom Navigation + Collapsible 3D Tray */}
      <BottomControlDock
        activeTab={activeTab}
        onChangeTab={(tab) => {
          mechanicalAudio.playToggleSwitch(true);
          handleChangeTab(tab);
        }}
        dashboardOpen={dashboardOpen}
        onToggleDashboard={() => {
          mechanicalAudio.playToggleSwitch(!dashboardOpen);
          setDashboardOpen((v) => !v);
        }}
        onOpenBikeStatus={() => {
          mechanicalAudio.playToggleSwitch(true);
          setDashboardOpen(false);
          setStatusModalOpen(true);
        }}
        hasDueMaintenance={hasDueMaintenance}
        explodeAmount={explodeAmount}
        onChangeExplode={handleChangeExplode}
        activeSystem={activeSystem}
        onChangeSystem={(sys) => {
          mechanicalAudio.playToggleSwitch(sys !== 'all');
          setActiveSystem(sys);
        }}
        colorwayId={colorwayId}
        onChangeColorway={(id) => {
          mechanicalAudio.playPartClick();
          setColorwayId(id);
        }}
        showLeaderLines={showLeaderLines}
        onToggleLeaderLines={() => {
          mechanicalAudio.playToggleSwitch(!showLeaderLines);
          setShowLeaderLines((v) => !v);
        }}
        xrayMode={xrayMode}
        onToggleXray={() => {
          mechanicalAudio.playToggleSwitch(!xrayMode);
          setXrayMode((v) => !v);
        }}
        isSpinning={isSpinning}
        onToggleSpin={() => {
          mechanicalAudio.playToggleSwitch(!isSpinning);
          setIsSpinning((v) => !v);
        }}
        showPartLabels={showPartLabels}
        onTogglePartLabels={() => {
          mechanicalAudio.playToggleSwitch(!showPartLabels);
          setShowPartLabels((v) => !v);
        }}
        onSelectCameraPreset={handleSelectCameraPreset}
        isCollapsed={dockCollapsed}
        onToggleCollapse={() => {
          mechanicalAudio.playToggleSwitch(dockCollapsed);
          setDockCollapsed((v) => !v);
        }}
      />

      {/* Torque & Home Tools Quick Reference Dialog */}
      <ToolsTorqueModal
        open={torqueModalOpen}
        soundEnabled={persisted.soundEnabled}
        onToggleSound={handleToggleSound}
        onSimulateBoltTorque={handleSimulateBoltTorque}
        onClose={() => setTorqueModalOpen(false)}
      />

      {/* Tire PSI / Fork Preload Calculator, Odometer & Maintenance Logbook Dialog */}
      <BikeStatusModal
        open={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        odometerKm={persisted.odometerKm}
        riderWeightKg={persisted.riderWeightKg}
        preferredTerrain={persisted.preferredTerrain}
        lastServiceKm={persisted.lastServiceKm}
        maintenanceLogs={persisted.maintenanceLogs}
        lastMaintenanceAt={persisted.lastMaintenanceAt}
        onChangeRiderSetup={handleChangeRiderSetup}
        onChangeOdometerKm={handleChangeOdometerKm}
        onMarkServiceDone={handleMarkServiceDone}
        onAddLog={handleAddMaintenanceLog}
        onDeleteLog={handleDeleteMaintenanceLog}
      />
    </div>
  );
}
