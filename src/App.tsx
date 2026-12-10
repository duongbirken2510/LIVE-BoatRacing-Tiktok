import { useEffect, useState } from 'react';
import { IS_ACTIVATE, IS_STAGE } from './live/page';
import { ActivatePage } from './live/ActivatePage';
import { StageFrame } from './live/StageFrame';
import { Dashboard } from './live/Dashboard';
import { voice } from './live/voice';
import { sfx } from './game/sfx';
import { useGame } from './game/useGame';
import { GameStage } from './game/GameStage';
import { IS_ANDROID_APP } from './mobile/nativeBridge';
import { MobileLiveShell } from './mobile/MobileLiveShell';

function MainApp() {
  const game = useGame();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    voice.onBlocked = () => setBlocked(true);
    if (!IS_STAGE && !IS_ANDROID_APP) {
      const notifyTray = () => {
        try {
          navigator.sendBeacon?.('/api/system/tray-ping');
        } catch {}
      };
      window.addEventListener('pagehide', notifyTray);
      return () => window.removeEventListener('pagehide', notifyTray);
    }
  }, []);

  if (IS_ANDROID_APP) {
    return <MobileLiveShell game={game} />;
  }

  if (IS_STAGE) {
    const isEn = game.caiDat.liveLang === 'en';
    return (
      <div
        className="flex h-screen w-screen items-center justify-center bg-black"
        onClick={() => {
          setBlocked(false);
          sfx.resume();
        }}
      >
        <StageFrame>
          <GameStage game={game} />
        </StageFrame>
        {blocked && (
          <button className="fixed left-1/2 top-6 z-50 -translate-x-1/2 rounded-full bg-amber-500 px-8 py-4 text-2xl font-bold text-white shadow-2xl">
            {isEn ? '🔊 Click here to enable audio' : '🔊 Bấm vào đây để bật tiếng'}
          </button>
        )}
      </div>
    );
  }

  return (
    <Dashboard
      status={game.status}
      vieneu={game.vieneu}
      stageCount={game.stageCount}
      view={game.view}
      caiDat={game.caiDat}
      tayCheoList={game.tayCheoList}
      onRefreshPersistence={game.refreshPersistence}
      channelName={game.channelName}
      preview={
        <StageFrame maxHeight={680}>
          <GameStage game={game} lite />
        </StageFrame>
      }
    />
  );
}

export default function App() {
  if (!IS_ANDROID_APP && IS_ACTIVATE) {
    return <ActivatePage />;
  }
  return <MainApp />;
}
