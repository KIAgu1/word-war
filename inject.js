(() => {
  // 매크로 실행 상태와 기본 동작 설정입니다.
  const CFG = { intervalMs: 10, useKeyFallback: true };
  let autoTimer = null;
  let lastClickedSig = "";

  // 새 라운드 생성 결과를 보관해 자동 클릭에서 사용합니다.
  function hookBuildRound() {
    if (!window.WB || typeof window.WB.buildRound !== "function") return setTimeout(hookBuildRound, 50);
    if (window.WB.__helperHooked) return;
    window.WB.__helperHooked = true;
    const original = window.WB.buildRound.bind(window.WB);
    window.WB.buildRound = function (list) {
      const round = original(list);
      window.__LAST_ROUND = round;
      window.__Q_IDX = 0;
      lastClickedSig = "";
      return round;
    };
  }
  hookBuildRound();

  // 화면의 현재 문제 번호를 읽고 없으면 매크로 인덱스를 씁니다.
  function getCurrentIndex() {
    const match = (document.body?.innerText || "").match(/(\d+)\s*번째\s*문제/);
    return match ? Math.max(0, Number(match[1]) - 1) : (window.__Q_IDX || 0);
  }

  // 정답 텍스트 또는 번호가 표시된 보기 요소를 찾습니다.
  function findAnswerElement(question) {
    const answer = String(question.choices?.[question.ans] || "").trim();
    const number = String(question.ans + 1);
    const candidates = [...document.querySelectorAll("button,[role='button'],div,li,label,span")]
      .filter((el) => !el.closest("#wb-helper-panel") && el.getClientRects().length && el.offsetHeight >= 22 && el.offsetHeight <= 220);
    const exact = candidates.filter((el) => {
      const text = (el.innerText || "").replace(/\s+/g, " ").trim();
      return text === answer || text === `${number} ${answer}` || text === `${number}${answer}` || text === `${number}. ${answer}`;
    }).sort((a, b) => a.offsetWidth * a.offsetHeight - b.offsetWidth * b.offsetHeight);
    if (exact.length) return exact[0];
    return candidates.find((el) => new RegExp(`^${number}\\s*.+`).test((el.innerText || "").replace(/\s+/g, " ").trim())) || null;
  }

  // 정답 보기 클릭 또는 숫자키 폴백을 수행합니다.
  function clickCurrentAnswer() {
    const index = getCurrentIndex();
    const question = window.__LAST_ROUND?.[index];
    if (!question) { setStatus("대기 중 (게임 시작 후 사용 가능)"); return false; }
    const number = question.ans + 1;
    const answer = findAnswerElement(question);
    if (answer) (answer.closest("button,[role='button'],a,label") || answer).click();
    else if (CFG.useKeyFallback) {
      const key = String(number), code = 48 + number;
      ["keydown", "keypress", "keyup"].forEach((type) => document.dispatchEvent(new KeyboardEvent(type, { key, code: `Digit${key}`, keyCode: code, which: code, bubbles: true, cancelable: true })));
    } else { setStatus(`${number}번 보기를 찾지 못했습니다`); return false; }
    window.__Q_IDX = index + 1;
    setStatus(`${index + 1}번 문제 · ${number}번 정답 클릭`);
    return true;
  }

  // 연습 탭에서만 현재 문제의 오답 보기를 한 번 눌러 감점·대기 처리를 확인합니다.
  function clickWrongAnswerInPractice() {
    const practiceTab = document.getElementById("tabPractice");
    const index = getCurrentIndex();
    const question = window.__LAST_ROUND?.[index];
    if (!question || !Array.isArray(question.choices) || question.choices.length < 2) {
      setStatus("연습 문제를 찾지 못했습니다. 연습 게임을 시작한 뒤 눌러 주세요.");
      return false;
    }
    const wrongIndex = (question.ans + 1) % question.choices.length;
    const wrongQuestion = { ...question, ans: wrongIndex };
    const wrongChoice = findAnswerElement(wrongQuestion);
    if (!wrongChoice) {
      setStatus("오답 보기를 찾지 못했습니다.");
      return false;
    }
    (wrongChoice.closest("button,[role='button'],a,label") || wrongChoice).click();
    setStatus(`연습 오답 테스트: ${wrongIndex + 1}번 보기를 눌렀습니다.`);
    return true;
  }

  // 자동 클릭은 문제마다 한 번만 정답을 누르고 완료 시 멈춥니다.
  function toggleAuto() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; setStatus("자동 클릭 중지"); updateAutoButton(); return; }
    autoTimer = setInterval(() => {
      const round = window.__LAST_ROUND;
      if (!round) return;
      const index = getCurrentIndex();
      if (index >= round.length) { toggleAuto(); setStatus("라운드 완료"); return; }
      const sig = `${index}:${round[index]?.key}`;
      if (sig !== lastClickedSig && clickCurrentAnswer()) lastClickedSig = sig;
    }, CFG.intervalMs);
    setStatus(`자동 클릭 실행 중 (${CFG.intervalMs}ms)`);
    updateAutoButton();
  }

  // 패널을 화면에 한 번만 만들고 게임 설정 조절 버튼을 연결합니다.
  function mountPanel() {
    if (!document.body || document.getElementById("wb-helper-panel")) return;

    const panel = document.createElement("section");
    panel.id = "wb-helper-panel";
    panel.style.cssText = "position:fixed;top:16px;right:16px;z-index:2147483647;width:286px;padding:14px;background:#101b2d;color:#f8fafc;border:1px solid #38506f;border-radius:14px;box-shadow:0 16px 42px #02081788;font:13px system-ui,sans-serif;user-select:none";
    panel.innerHTML = `
      <header id="wb-drag-handle" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;cursor:move">
        <strong style="font-size:15px">WB 관리자 설정</strong>
        <button id="wb-hide" style="background:#334155;color:#fff;border:0;border-radius:5px;padding:4px 8px;cursor:pointer">접기</button>
      </header>
      <div id="wb-settings-body">
        <div id="wb-status" style="padding:8px;background:#1e293b;border-radius:7px;margin-bottom:10px;color:#cbd5e1">게임 설정을 기다리는 중</div>
        <div style="display:flex;gap:5px;margin-bottom:6px"><button id="wb-once">1회 클릭</button><button id="wb-auto">자동 시작 (Alt+S)</button></div>
        <button id="wb-wrong-practice" style="width:100%;margin-bottom:10px;background:#7f1d1d;color:#fff;border:0;border-radius:5px;padding:7px;cursor:pointer">연습 오답 테스트</button>
        <div style="color:#94a3b8;font-size:11px;margin:8px 0 5px">게임 시간 빠른 설정</div>
        <div style="display:flex;gap:4px;margin-bottom:9px">
          <button data-setting="GAME_MS" data-value="60000">1분</button><button data-setting="GAME_MS" data-value="180000">3분</button><button data-setting="GAME_MS" data-value="300000">5분</button><button data-setting="GAME_MS" data-value="600000">10분</button>
        </div>
        <div style="color:#94a3b8;font-size:11px;margin:8px 0 5px">문제 시간 빠른 설정</div>
        <div style="display:flex;gap:4px;margin-bottom:9px">
          <button data-setting="Q_MS" data-value="5000">5초</button><button data-setting="Q_MS" data-value="10000">10초</button><button data-setting="Q_MS" data-value="20000">20초</button><button data-setting="Q_MS" data-value="30000">30초</button>
        </div>
        <details style="margin:10px 0">
          <summary style="cursor:pointer;color:#cbd5e1;padding:5px 0">시간·점수 세부 설정</summary>
          <div style="font-size:10px;color:#94a3b8;margin:3px 0 7px">게임 시작 전에 값을 입력하고 적용하세요.</div>
          <div style="display:grid;grid-template-columns:minmax(0,1fr) 76px 42px;gap:5px;align-items:center">
            <label for="wb-rule-game">게임 전체 시간 (초)</label><input id="wb-rule-game" data-rule="gameSeconds" type="number" min="1" step="1"><button data-apply-rule="gameSeconds">적용</button>
            <label for="wb-rule-question">문제 제한 시간 (초)</label><input id="wb-rule-question" data-rule="questionSeconds" type="number" min="1" step="1"><button data-apply-rule="questionSeconds">적용</button>
            <label for="wb-rule-altitude">고지 선 간격</label><input id="wb-rule-altitude" data-rule="altitudeStep" type="number" min="1" step="1"><button data-apply-rule="altitudeStep">적용</button>
            <label for="wb-rule-penalty">오답 감점</label><input id="wb-rule-penalty" data-rule="wrongPenalty" type="number" min="-50000" step="1"><button data-apply-rule="wrongPenalty">적용</button>
            <label for="wb-rule-lock">오답 뒤 대기 (초)</label><input id="wb-rule-lock" data-rule="wrongLockSeconds" type="number" min="0" step="0.1"><button data-apply-rule="wrongLockSeconds">적용</button>
            <label for="wb-rule-correct-lock">정답 뒤 대기 (초)</label><input id="wb-rule-correct-lock" data-rule="correctLockSeconds" type="number" min="0" step="0.1"><button data-apply-rule="correctLockSeconds">적용</button>
            <label for="wb-rule-suspect">⚠ 표시 기준 점수</label><input id="wb-rule-suspect" data-rule="suspectScore" type="number" min="0" step="100"><button data-apply-rule="suspectScore">적용</button>
            <label for="wb-rule-base-points">정답 기본 점수</label><input id="wb-rule-base-points" data-rule="basePoints" type="number" min="0" step="10" value="100"><button data-apply-rule="basePoints">적용</button>
            <label for="wb-rule-speed-bonus">빠른 정답 보너스</label><input id="wb-rule-speed-bonus" data-rule="speedBonusPoints" type="number" min="0" step="10" value="50"><button data-apply-rule="speedBonusPoints">적용</button>
          </div>
        </details>
        <div style="color:#fbbf24;font-size:11px;line-height:1.4">현재 브라우저 페이지에만 적용됩니다. Firebase 저장은 연결되지 않았습니다.</div>
      </div>`;

    // 설정 버튼은 기존 1~4번 버튼과 비슷한 단순한 모양으로 통일합니다.
    panel.querySelectorAll("button[data-setting]").forEach((button) => {
      button.style.cssText = "flex:1;background:#334155;color:#fff;border:0;border-radius:5px;padding:6px 3px;cursor:pointer";
      button.addEventListener("click", () => applySetting(button.dataset.setting, Number(button.dataset.value)));
    });
    // 자동 실행 버튼도 설정 버튼과 같은 작은 버튼 디자인으로 맞춥니다.
    panel.querySelectorAll("#wb-once,#wb-auto").forEach((button) => {
      button.style.cssText = "flex:1;background:#334155;color:#fff;border:0;border-radius:5px;padding:6px 3px;cursor:pointer";
    });
    // 연습 오답 버튼은 practice 탭 여부를 매번 확인하는 함수만 호출합니다.
    panel.querySelector("#wb-wrong-practice").addEventListener("click", clickWrongAnswerInPractice);
    document.body.appendChild(panel);

    // 현재 게임 규칙을 입력 칸의 기본값으로 채웁니다.
    const currentRules = window.GAME_RULES || {};
    const currentGame = window.WB || {};
    panel.querySelectorAll("input[data-rule]").forEach((input) => {
      input.style.cssText = "box-sizing:border-box;width:88px;padding:5px;border:1px solid #475569;border-radius:5px;background:#1e293b;color:white";
      const key = input.dataset.rule;
      const gameValue = key === "gameSeconds" ? currentGame.GAME_MS / 1000
        : key === "questionSeconds" ? currentGame.Q_MS / 1000
        : key === "altitudeStep" ? currentGame.STEP
        : key === "wrongPenalty" ? currentGame.WRONG_PENALTY
        : key === "wrongLockSeconds" ? currentGame.WRONG_LOCK_MS / 1000
        : key === "correctLockSeconds" ? currentGame.CORRECT_LOCK_MS / 1000
        : null;
      if (key === "basePoints") input.value = currentGame.__helperBasePoints ?? 100;
      else if (key === "speedBonusPoints") input.value = currentGame.__helperSpeedBonus ?? 50;
      else input.value = currentRules[key] ?? gameValue ?? (key === "correctLockSeconds" ? 0.9 : "");
    });
    // 각 입력칸 옆의 버튼으로 해당 규칙 하나만 적용합니다.
    panel.querySelectorAll("button[data-apply-rule]").forEach((button) => {
      button.style.cssText = "background:#2563eb;color:#fff;border:0;border-radius:5px;padding:5px 2px;font-size:10px;cursor:pointer";
      button.addEventListener("click", () => applySingleRule(button.dataset.applyRule));
    });

    // 1회 클릭과 자동 시작·중지 버튼을 매크로 함수에 연결합니다.
    document.getElementById("wb-once").addEventListener("click", clickCurrentAnswer);
    document.getElementById("wb-auto").addEventListener("click", toggleAuto);
    window.addEventListener("keydown", (event) => {
      if (event.altKey && event.key.toLowerCase() === "s" && !event.target.closest?.("#wb-helper-panel")) {
        event.preventDefault();
        toggleAuto();
      }
    });

    // 접기 버튼은 패널 제목을 남기고 설정 버튼 영역만 숨깁니다.
    document.getElementById("wb-hide").addEventListener("click", () => {
      const body = document.getElementById("wb-settings-body");
      body.hidden = !body.hidden;
      document.getElementById("wb-hide").textContent = body.hidden ? "펼치기" : "접기";
    });

    // 제목 부분을 포인터로 끌어 패널을 화면 안에서 이동시킵니다.
    const handle = document.getElementById("wb-drag-handle");
    let drag = null;
    handle.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      const rect = panel.getBoundingClientRect();
      drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = "auto";
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (!drag) return;
      panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, event.clientX - drag.x))}px`;
      panel.style.top = `${Math.max(0, Math.min(innerHeight - panel.offsetHeight, event.clientY - drag.y))}px`;
    });
    handle.addEventListener("pointerup", () => { drag = null; });
    handle.addEventListener("pointercancel", () => { drag = null; });
  }

  // window.WB가 만들어진 뒤 선택한 값을 현재 게임 객체에 반영합니다.
  function applySetting(name, value) {
    const game = window.WB;
    const status = document.getElementById("wb-status");
    // 빠른 시간 프리셋도 다음 게임 초기화에 쓰이도록 GAME_RULES와 입력칸을 함께 갱신합니다.
    const ruleMap = { GAME_MS: ["gameSeconds", 1000], Q_MS: ["questionSeconds", 1000], STEP: ["altitudeStep", 1], WRONG_PENALTY: ["wrongPenalty", 1], WRONG_LOCK_MS: ["wrongLockSeconds", 1000] };
    const mapped = ruleMap[name];
    if (mapped && window.GAME_RULES) window.GAME_RULES[mapped[0]] = value / mapped[1];
    const ruleInput = mapped && document.querySelector(`#wb-helper-panel [data-rule="${mapped[0]}"]`);
    if (ruleInput) ruleInput.value = value / mapped[1];
    if (!game) {
      if (window.GAME_RULES && mapped) {
        if (status) status.textContent = "프리셋을 GAME_RULES에 적용했습니다. 게임을 시작하세요.";
        return;
      }
      if (status) status.textContent = "게임 규칙을 찾지 못했습니다";
      return;
    }
    if (!(name in game)) {
      if (status) status.textContent = `게임에서 ${name} 설정을 찾지 못했습니다`;
      return;
    }
    game[name] = value;
    if (status) status.textContent = `${name}을(를) ${value}${name.endsWith("_MS") ? "ms" : "점"}로 변경했습니다 (현재 페이지 한정)`;
  }

  // 옆의 적용 버튼을 누른 규칙 하나만 검사해 GAME_RULES와 WB에 반영합니다.
  function applySingleRule(ruleName) {
    const status = document.getElementById("wb-status");
    const mapping = {
      gameSeconds: { wb: "GAME_MS", factor: 1000 },
      questionSeconds: { wb: "Q_MS", factor: 1000 },
      altitudeStep: { wb: "STEP", factor: 1 },
      wrongPenalty: { wb: "WRONG_PENALTY", factor: 1 },
      wrongLockSeconds: { wb: "WRONG_LOCK_MS", factor: 1000 },
      correctLockSeconds: { wb: "CORRECT_LOCK_MS", factor: 1000 },
      suspectScore: {}, basePoints: {}, speedBonusPoints: {}
    };
    const input = document.querySelector(`#wb-helper-panel input[data-rule="${ruleName}"]`);
    const value = Number(input?.value);
    if (!input || input.value === "" || !Number.isFinite(value) || value < Number(input.min)) {
      if (status) status.textContent = "이 항목의 숫자 입력값을 확인해 주세요.";
      input?.focus();
      return;
    }
    const rule = mapping[ruleName];
    if (!rule) return;
    // GAME_RULES 값은 다음 게임 초기화에서도 읽을 수 있도록 함께 갱신합니다.
    if (window.GAME_RULES) window.GAME_RULES[ruleName] = value;
    const game = window.WB;
    if (game && rule.wb) game[rule.wb] = value * rule.factor;
    if (game && (ruleName === "basePoints" || ruleName === "speedBonusPoints")) {
      // 기본점수와 속도 보너스는 입력칸의 상대 값도 반영해 계산식을 갱신합니다.
      const base = Number(document.querySelector('[data-rule="basePoints"]').value);
      const bonus = Number(document.querySelector('[data-rule="speedBonusPoints"]').value);
      game.__helperBasePoints = base;
      game.__helperSpeedBonus = bonus;
      game.points = (elapsedMs) => {
        const duration = Number(game.Q_MS) || 1;
        return base + Math.round(Math.max(0, duration - elapsedMs) / duration * bonus);
      };
    }
    if (!window.GAME_RULES && !game) {
      if (status) status.textContent = "GAME_RULES 또는 WB를 찾지 못했습니다. 게임 페이지가 준비된 뒤 적용하세요.";
      return;
    }
    if (status) status.textContent = `${input.previousElementSibling?.textContent || ruleName} 값을 적용했습니다.`;
    if (ruleName === "correctLockSeconds") setStatus("설정값은 반영됐습니다. 게임 원본도 CORRECT_LOCK_MS를 읽도록 연결해야 정답 대기 시간이 바뀝니다.");
  }

  // 상태 문구와 자동 실행 버튼의 라벨을 갱신합니다.
  function setStatus(message) {
    const status = document.getElementById("wb-status");
    if (status) status.textContent = message;
  }
  function updateAutoButton() {
    const button = document.getElementById("wb-auto");
    if (button) button.textContent = autoTimer ? "자동 중지 (Alt+S)" : "자동 시작 (Alt+S)";
  }

  // 게임 코드가 document_start 이후 WB를 만들 수 있어 패널 생성은 반복 확인합니다.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountPanel, { once: true });
  else mountPanel();
  setInterval(mountPanel, 1000);
})();
