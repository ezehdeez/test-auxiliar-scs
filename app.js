const startView = document.querySelector("#start-view");
const quizView = document.querySelector("#quiz-view");
const resultsView = document.querySelector("#results-view");
const startButton = document.querySelector("#start-button");
const startError = document.querySelector("#start-error");
const answerList = document.querySelector("#answer-list");
const answerFeedback = document.querySelector("#answer-feedback");
const nextButton = document.querySelector("#next-button");
const previousButton = document.querySelector("#previous-button");
const clearAnswerButton = document.querySelector("#clear-answer-button");
const timerDisplay = document.querySelector("#timer-display");
const timerValue = document.querySelector("#timer-value");
const reviewButton = document.querySelector("#review-button");
const reviewCount = document.querySelector("#review-count");
const reviewStorageError = document.querySelector("#review-storage-error");
const resultsStorageError = document.querySelector("#results-storage-error");
const quizPenaltyNote = document.querySelector("#quiz-penalty-note");

const MISSED_QUESTIONS_KEY = "opotest.failed-question-numbers.v1";
const PENALTY_PREFERENCE_KEY = "opotest.penalty-preference.v1";

let questionBank = [];
let testQuestions = [];
let answers = [];
let currentIndex = 0;
let testMode = "study";
let penaltyPreference = { enabled: true, factor: 3 };
let preferenceStorageError = "";
let timerDeadline = 0;
let timerInterval = null;

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items;
}

function validateQuestions(data) {
  if (!Array.isArray(data)) {
    throw new Error("El archivo de preguntas no contiene una lista válida.");
  }

  const questionNumbers = new Set();
  for (const question of data) {
    if (
      !Number.isInteger(question.numero) ||
      typeof question.pregunta !== "string" ||
      typeof question.respuesta_correcta !== "string" ||
      !Array.isArray(question.respuestas_incorrectas) ||
      question.respuestas_incorrectas.length !== 3 ||
      !question.respuestas_incorrectas.every((answer) => typeof answer === "string")
    ) {
      throw new Error("Hay una pregunta con un formato incorrecto en el banco.");
    }

    if (questionNumbers.has(question.numero)) {
      throw new Error(`El número de pregunta ${question.numero} está duplicado.`);
    }
    questionNumbers.add(question.numero);
  }

  if (data.length < 20) {
    throw new Error("El banco debe contener al menos 20 preguntas para iniciar un test.");
  }

  return data;
}

function setView(activeView) {
  for (const view of [startView, quizView, resultsView]) {
    view.hidden = view !== activeView;
  }
}

function renderPenaltyPreference() {
  const enabledInputs = [
    document.querySelector("#penalty-enabled"),
    document.querySelector("#penalty-enabled-results"),
  ];
  const factorSelects = [
    document.querySelector("#penalty-factor"),
    document.querySelector("#penalty-factor-results"),
  ];
  const choiceContainers = [
    document.querySelector("#penalty-choice"),
    document.querySelector("#penalty-choice-results"),
  ];
  const errorMessages = [
    document.querySelector("#preference-error"),
    document.querySelector("#preference-error-results"),
  ];

  enabledInputs.forEach((input) => {
    input.checked = penaltyPreference.enabled;
    input.setAttribute("aria-checked", String(penaltyPreference.enabled));
  });
  factorSelects.forEach((select) => {
    select.value = String(penaltyPreference.factor);
  });
  choiceContainers.forEach((container) => {
    container.hidden = !penaltyPreference.enabled;
  });
  errorMessages.forEach((message) => {
    message.textContent = preferenceStorageError;
    message.hidden = !preferenceStorageError;
  });
}

function loadPenaltyPreference() {
  let storedPreference;
  try {
    storedPreference = localStorage.getItem(PENALTY_PREFERENCE_KEY);
  } catch {
    preferenceStorageError =
      "No se pudo leer la preferencia guardada; se usa el valor predeterminado temporalmente.";
    renderPenaltyPreference();
    return;
  }

  if (storedPreference !== null) {
    try {
      const saved = JSON.parse(storedPreference);
      if (
        typeof saved.enabled !== "boolean" ||
        ![3, 4].includes(saved.factor)
      ) {
        throw new Error("Preferencia no válida.");
      }
      penaltyPreference = { enabled: saved.enabled, factor: saved.factor };
    } catch {
      preferenceStorageError =
        "La preferencia guardada no es válida; se usa el valor predeterminado.";
    }
  } else {
    savePenaltyPreference();
    return;
  }
  renderPenaltyPreference();
}

function savePenaltyPreference() {
  try {
    localStorage.setItem(
      PENALTY_PREFERENCE_KEY,
      JSON.stringify(penaltyPreference),
    );
    preferenceStorageError = "";
  } catch {
    preferenceStorageError =
      "No se pudo guardar la preferencia en el navegador; se aplicará solo durante esta sesión.";
  }
  renderPenaltyPreference();
}

function updatePenaltyPreference(event) {
  const control = event.currentTarget;
  if (control.type === "checkbox") {
    penaltyPreference.enabled = control.checked;
  } else {
    penaltyPreference.factor = Number(control.value);
  }
  savePenaltyPreference();
  if (!resultsView.hidden) {
    updateResultGrade();
  }
}

function updateQuizPenaltyNote() {
  quizPenaltyNote.textContent = penaltyPreference.enabled
    ? `Penalización 1/${penaltyPreference.factor}`
    : "Sin penalización";
  quizPenaltyNote.classList.toggle("is-enabled", penaltyPreference.enabled);
}

function updateResultGrade() {
  const correct = Number(document.querySelector("#correct-total").textContent);
  const incorrect = Number(document.querySelector("#incorrect-total").textContent);
  const total = Number(document.querySelector("#completed-total").textContent);
  const percentage = Number(document.querySelector("#score-percent").textContent);
  const netCorrect = correct - (
    penaltyPreference.enabled ? incorrect / penaltyPreference.factor : 0
  );
  const grade = Math.max(0, (netCorrect / total) * 10);

  document.querySelector("#score-grade").textContent =
    new Intl.NumberFormat("es-ES", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(grade);
  document.querySelector("#penalty-summary").textContent =
    penaltyPreference.enabled
      ? `Con penalización 1/${penaltyPreference.factor}: cada ${penaltyPreference.factor} fallos restan 1 acierto. Las respuestas en blanco no penalizan.`
      : "Sin penalización: las respuestas incorrectas y en blanco no restan aciertos.";
  document.querySelector("#results-message").textContent =
    percentage === 100
      ? "¡Impecable! Has acertado todas las preguntas."
      : grade >= 7
        ? "Vas por muy buen camino. Sigue así."
        : "Cada sesión cuenta. Repasa y vuelve a intentarlo.";
}

async function loadQuestions() {
  startButton.disabled = true;
  try {
    const response = await fetch("preguntas.json");
    if (!response.ok) {
      throw new Error(`No se pudo cargar el banco de preguntas (${response.status}).`);
    }

    questionBank = validateQuestions(await response.json());
    document.querySelector("#bank-count").textContent =
      `${questionBank.length} preguntas`;
    updateReviewButton();
    startButton.disabled = false;
  } catch (error) {
    startError.textContent = error instanceof Error
      ? error.message
      : "No se pudo cargar el banco de preguntas.";
    startError.hidden = false;
  }
}

function getSavedFailedQuestionNumbers() {
  let storedNumbers;
  try {
    storedNumbers = localStorage.getItem(MISSED_QUESTIONS_KEY);
  } catch {
    throw new Error("No se pudo acceder al almacenamiento local del navegador.");
  }

  if (storedNumbers === null) {
    return [];
  }

  let numbers;
  try {
    numbers = JSON.parse(storedNumbers);
  } catch {
    throw new Error("La lista guardada de preguntas falladas no es válida.");
  }

  if (!Array.isArray(numbers) || !numbers.every(Number.isInteger)) {
    throw new Error("La lista guardada de preguntas falladas no es válida.");
  }

  const knownQuestionNumbers = new Set(questionBank.map((question) => question.numero));
  if (numbers.some((number) => !knownQuestionNumbers.has(number))) {
    throw new Error("La lista de repaso contiene preguntas que ya no están en el banco.");
  }

  return [...new Set(numbers)].sort((first, second) => first - second);
}

function updateReviewButton() {
  try {
    const numbers = getSavedFailedQuestionNumbers();
    reviewCount.textContent = String(numbers.length);
    reviewButton.disabled = numbers.length === 0;
    reviewStorageError.hidden = true;
  } catch (error) {
    reviewCount.textContent = "!";
    reviewButton.disabled = true;
    reviewStorageError.textContent = error instanceof Error
      ? error.message
      : "No se pudo cargar la lista de preguntas falladas.";
    reviewStorageError.hidden = false;
  }
}

function saveFailedQuestionNumbers(failedNumbers) {
  const savedNumbers = new Set(getSavedFailedQuestionNumbers());
  for (const number of failedNumbers) {
    savedNumbers.add(number);
  }

  try {
    localStorage.setItem(
      MISSED_QUESTIONS_KEY,
      JSON.stringify([...savedNumbers].sort((first, second) => first - second)),
    );
  } catch {
    throw new Error("No se pudieron guardar las preguntas falladas en el navegador.");
  }
}

function startTest({ review = false } = {}) {
  const selectedCount = Number(
    document.querySelector('input[name="question-count"]:checked').value,
  );
  testMode = document.querySelector('input[name="test-mode"]:checked').value;
  const durationMinutes = document.querySelector("#time-limit").valueAsNumber;
  if (!review && questionBank.length < selectedCount) {
    startError.textContent =
      `El banco solo tiene ${questionBank.length} preguntas; elige una sesión más corta.`;
    startError.hidden = false;
    return;
  }
  if (
    testMode === "exam" &&
    (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300)
  ) {
    startError.textContent = "El tiempo debe ser un número entero entre 1 y 300 minutos.";
    startError.hidden = false;
    document.querySelector("#time-limit").focus();
    return;
  }

  let questionPool = questionBank;
  if (review) {
    let failedNumbers;
    try {
      failedNumbers = getSavedFailedQuestionNumbers();
    } catch (error) {
      reviewStorageError.textContent = error instanceof Error
        ? error.message
        : "No se pudo cargar la lista de preguntas falladas.";
      reviewStorageError.hidden = false;
      updateReviewButton();
      return;
    }

    const failedSet = new Set(failedNumbers);
    questionPool = questionBank.filter((question) => failedSet.has(question.numero));
    if (questionPool.length === 0) {
      updateReviewButton();
      return;
    }
  }

  startError.hidden = true;
  reviewStorageError.hidden = true;
  const testLength = review ? questionPool.length : selectedCount;
  testQuestions = shuffle([...questionPool])
    .slice(0, testLength)
    .map((question) => ({
      ...question,
      options: shuffle([
        { text: question.respuesta_correcta, correct: true },
        ...question.respuestas_incorrectas.map((text) => ({ text, correct: false })),
      ]),
    }));
  answers = Array(testQuestions.length).fill(null);
  currentIndex = 0;
  document.querySelector("#total-number").textContent = String(testQuestions.length);
  const progress = document.querySelector(".progress-track");
  progress.setAttribute("aria-valuemax", String(testQuestions.length));
  document.querySelector("#question-nav-section").hidden = testMode !== "exam";
  document.querySelector("#finish-simulation").hidden = testMode !== "exam";
  timerDisplay.hidden = testMode !== "exam";
  updateQuizPenaltyNote();
  setView(quizView);
  renderQuestion();
  stopTimer();
  if (testMode === "exam") {
    timerDeadline = Date.now() + durationMinutes * 60_000;
    updateTimer();
    timerInterval = window.setInterval(updateTimer, 250);
  }
}

function renderQuestion() {
  const question = testQuestions[currentIndex];
  const answer = answers[currentIndex];
  const total = testQuestions.length;
  const answered = answers.filter((item) => item !== null).length;
  const questionNumber = currentIndex + 1;

  document.querySelector("#current-number").textContent =
    String(questionNumber).padStart(2, "0");
  document.querySelector("#question-origin").textContent = String(question.numero);
  document.querySelector("#quiz-question").textContent = question.pregunta;
  document.querySelector("#answered-count").textContent =
    `${answered} respondida${answered === 1 ? "" : "s"}`;
  document.querySelector("#remaining-count").textContent =
    `${total - answered} por responder`;

  const progress = document.querySelector(".progress-track");
  progress.setAttribute("aria-valuenow", String(answered));
  document.querySelector("#progress-fill").style.width =
    `${(answered / total) * 100}%`;

  const questionNav = document.querySelector("#question-nav");
  questionNav.replaceChildren();
  if (testMode === "exam") {
    testQuestions.forEach((item, index) => {
      const navButton = document.createElement("button");
      navButton.className = "question-nav-button";
      navButton.type = "button";
      navButton.textContent = String(index + 1);
      navButton.setAttribute(
        "aria-label",
        `Pregunta ${index + 1}${answers[index] === null ? ", en blanco" : ", respondida"}`,
      );
      if (answers[index] !== null) {
        navButton.classList.add("is-answered");
      }
      if (index === currentIndex) {
        navButton.classList.add("is-current");
        navButton.setAttribute("aria-current", "step");
      }
      navButton.addEventListener("click", () => {
        currentIndex = index;
        renderQuestion();
      });
      questionNav.append(navButton);
    });
  }

  answerList.replaceChildren();
  question.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.className = "answer-option";
    button.type = "button";
    button.disabled = testMode === "study" && answer !== null;
    button.setAttribute("aria-pressed", String(answer?.selectedIndex === index));

    const letter = document.createElement("span");
    letter.className = "answer-letter";
    letter.textContent = String.fromCharCode(65 + index);
    letter.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.className = "answer-text";
    text.textContent = option.text;
    button.append(letter, text);

    if (answer?.selectedIndex === index) {
      if (testMode === "study") {
        button.classList.add(option.correct ? "is-correct" : "is-incorrect");
      } else {
        button.classList.add("is-selected");
      }
    } else if (testMode === "study" && answer !== null && option.correct) {
      button.classList.add("is-correct");
    }

    button.addEventListener("click", () => selectAnswer(index));
    answerList.append(button);
  });

  answerFeedback.hidden = testMode !== "study" || answer === null;
  answerFeedback.classList.toggle(
    "is-incorrect",
    testMode === "study" && answer !== null && !answer.correct,
  );
  if (testMode === "study" && answer !== null) {
    const title = document.createElement("strong");
    title.textContent = answer.correct ? "¡Respuesta correcta!" : "Respuesta incorrecta";
    answerFeedback.replaceChildren(title);
    if (!answer.correct) {
      const correctAnswer = document.createElement("span");
      correctAnswer.textContent =
        `La respuesta correcta es: ${question.respuesta_correcta}`;
      answerFeedback.append(correctAnswer);
    }
  } else {
    answerFeedback.replaceChildren();
  }

  clearAnswerButton.hidden = testMode !== "exam" || answer === null;
  previousButton.disabled = currentIndex === 0;
  nextButton.disabled = testMode === "exam"
    ? currentIndex === total - 1
    : answer === null;
  nextButton.innerHTML = testMode === "study" && currentIndex === total - 1
    ? 'Ver resultados <span aria-hidden="true">→</span>'
    : 'Siguiente <span aria-hidden="true">→</span>';
}

function selectAnswer(selectedIndex) {
  if (testMode === "study" && answers[currentIndex] !== null) {
    return;
  }
  const selectedOption = testQuestions[currentIndex].options[selectedIndex];
  answers[currentIndex] = {
    selectedIndex,
    selectedText: selectedOption.text,
    correct: selectedOption.correct,
  };
  renderQuestion();
}

function updateTimer() {
  const secondsLeft = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  timerValue.textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  timerDisplay.classList.toggle("is-urgent", secondsLeft <= 60);
  if (secondsLeft === 0) {
    finishSimulation();
  }
}

function stopTimer() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function clearCurrentAnswer() {
  if (testMode !== "exam") {
    return;
  }
  answers[currentIndex] = null;
  renderQuestion();
}

function showResults() {
  const correct = answers.filter((answer) => answer?.correct).length;
  const answered = answers.filter((answer) => answer !== null).length;
  const incorrect = answered - correct;
  const blank = answers.length - answered;
  const percentage = Math.round((correct / answers.length) * 100);
  document.querySelector("#score-percent").textContent = String(percentage);
  document.querySelector("#correct-total").textContent = String(correct);
  document.querySelector("#incorrect-total").textContent = String(incorrect);
  document.querySelector("#blank-total").textContent = String(blank);
  document.querySelector("#completed-total").textContent = String(answers.length);
  updateResultGrade();

  const reviewSection = document.querySelector("#review-section");
  const reviewList = document.querySelector("#review-list");
  const incorrectQuestions = testQuestions
    .map((question, index) => ({ question, answer: answers[index] }))
    .filter(({ answer }) => answer === null || !answer.correct);
  reviewList.replaceChildren();
  reviewSection.hidden = incorrectQuestions.length === 0;

  for (const { question, answer } of incorrectQuestions) {
    const item = document.createElement("article");
    item.className = "review-item";

    const prompt = document.createElement("p");
    prompt.className = "review-question";
    prompt.textContent = question.pregunta;

    const selected = document.createElement("p");
    selected.className = "review-answer";
    const selectedLabel = document.createElement("strong");
    selectedLabel.textContent = answer === null ? "Estado: " : "Tu respuesta: ";
    selected.append(
      selectedLabel,
      document.createTextNode(answer === null ? "En blanco" : answer.selectedText),
    );

    const correctAnswer = document.createElement("p");
    correctAnswer.className = "review-answer";
    const correctLabel = document.createElement("strong");
    correctLabel.textContent = "Respuesta correcta: ";
    correctAnswer.append(correctLabel, document.createTextNode(question.respuesta_correcta));

    item.append(prompt, selected, correctAnswer);
    reviewList.append(item);
  }

  const failedNumbers = testQuestions
    .map((question, index) => ({ question, answer: answers[index] }))
    .filter(({ answer }) => answer !== null && !answer.correct)
    .map(({ question }) => question.numero);
  resultsStorageError.hidden = true;
  if (failedNumbers.length > 0) {
    try {
      saveFailedQuestionNumbers(failedNumbers);
    } catch (error) {
      resultsStorageError.textContent = error instanceof Error
        ? error.message
        : "No se pudieron guardar las preguntas falladas.";
      resultsStorageError.hidden = false;
    }
  }

  setView(resultsView);
}

function finishSimulation() {
  if (quizView.hidden) {
    return;
  }
  stopTimer();
  timerDisplay.hidden = true;
  showResults();
}

function moveNext() {
  if (testMode === "study" && answers[currentIndex] === null) {
    return;
  }
  if (currentIndex === testQuestions.length - 1) {
    if (testMode === "study") {
      showResults();
    }
    return;
  }
  currentIndex += 1;
  renderQuestion();
}

function returnToStart() {
  stopTimer();
  setView(startView);
  updateReviewButton();
}

document.querySelectorAll('input[name="test-mode"]').forEach((input) => {
  input.addEventListener("change", () => {
    const examMode = input.value === "exam" && input.checked;
    document.querySelector("#timer-setting").hidden = !examMode;
    document.querySelector("#session-note").textContent = examMode
      ? "Corrección global al finalizar"
      : "Sin límite de tiempo · A tu ritmo";
  });
});
document.querySelectorAll(
  "#penalty-enabled, #penalty-enabled-results, #penalty-factor, #penalty-factor-results",
).forEach((control) => {
  control.addEventListener("change", updatePenaltyPreference);
});
startButton.addEventListener("click", startTest);
reviewButton.addEventListener("click", () => startTest({ review: true }));
nextButton.addEventListener("click", moveNext);
clearAnswerButton.addEventListener("click", clearCurrentAnswer);
document.querySelector("#finish-button").addEventListener("click", finishSimulation);
previousButton.addEventListener("click", () => {
  if (currentIndex > 0) {
    currentIndex -= 1;
    renderQuestion();
  }
});
document.querySelector("#exit-button").addEventListener("click", returnToStart);
document.querySelector("#retry-button").addEventListener("click", returnToStart);

loadPenaltyPreference();
loadQuestions();