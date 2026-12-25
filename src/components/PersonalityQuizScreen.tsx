import React, { useState } from 'react';
import { QUIZ_QUESTIONS } from '../data/karvaanData';

interface PersonalityQuizScreenProps {
  initialAnswers: Record<number, string>;
  onBackToWelcome: () => void;
  onCompleteQuiz: (answers: Record<number, string>) => void;
}

export const PersonalityQuizScreen: React.FC<PersonalityQuizScreenProps> = ({
  initialAnswers,
  onBackToWelcome,
  onCompleteQuiz,
}) => {
  // Start at question 3 if user hasn't started yet? No, start at Q1 so full 1-10 flow works seamlessly!
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>(() => ({
    ...initialAnswers,
  }));

  const question = QUIZ_QUESTIONS[currentIdx];
  const selectedOptionId = answers[question.id] ?? question.options[1].id;
  const progressPct = ((currentIdx + 1) / QUIZ_QUESTIONS.length) * 100;
  const isLast = currentIdx === QUIZ_QUESTIONS.length - 1;

  const handleSelectOption = (optionId: string) => {
    setAnswers((prev) => ({
      ...prev,
      [question.id]: optionId,
    }));
  };

  const handleBack = () => {
    if (currentIdx === 0) {
      onBackToWelcome();
    } else {
      setCurrentIdx((prev) => prev - 1);
    }
  };

  const handleNext = () => {
    const updatedAnswers = {
      ...answers,
      [question.id]: selectedOptionId,
    };
    setAnswers(updatedAnswers);
    if (isLast) {
      onCompleteQuiz(updatedAnswers);
    } else {
      setCurrentIdx((prev) => prev + 1);
    }
  };

  return (
    <div className="min-h-screen bg-[#f9f2ef] flex justify-center">
      <div className="w-full max-w-[430px] md:max-w-3xl min-h-screen bg-white flex flex-col justify-between relative shadow-xl overflow-hidden">
        {/* Top Bar & Progress */}
        <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-xl px-5 md:px-10 pt-4 pb-3 border-b border-[#e0c0b1]/25">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-[#1d1b19] hover:bg-[#f9f2ef] spring-tap cursor-pointer"
            >
              <span className="material-symbols-outlined text-[22px]">
                arrow_back
              </span>
            </button>

            <div className="px-3.5 py-1.5 rounded-full bg-[#ffdbca]/65 text-[#773300] font-semibold text-[13px] tabular-nums">
              Question {currentIdx + 1} of {QUIZ_QUESTIONS.length}
            </div>

            <button
              type="button"
              onClick={() => {
                const filled: Record<number, string> = { ...answers };
                QUIZ_QUESTIONS.forEach((q, i) => {
                  if (!filled[q.id]) {
                    filled[q.id] = q.options[i % 4].id;
                  }
                });
                onCompleteQuiz(filled);
              }}
              className="text-xs font-semibold text-[#584236] hover:text-[#9c4500] px-2 py-2 cursor-pointer"
            >
              Skip
            </button>
          </div>

          {/* Linear Progress Bar */}
          <div className="w-full h-1.5 bg-[#f3ede9] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#ff7a1a] rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        {/* Main Quiz Content */}
        <main className="flex-1 px-5 md:px-10 pt-6 pb-28 flex flex-col justify-center">
          <div className="mb-6">
            <h1 className="font-display text-[24px] md:text-[28px] leading-[30px] md:leading-[34px] font-bold tracking-tight text-[#1d1b19] text-balance">
              {question.prompt}
            </h1>
          </div>

          {/* 4 Tactile Option Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {question.options.map((opt) => {
              const isSelected = selectedOptionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectOption(opt.id)}
                  className={`group w-full text-left p-4 rounded-[24px] border-2 ambient-shadow flex items-center gap-3.5 spring-tap cursor-pointer ${
                    isSelected
                      ? 'bg-[#ffdbca]/50 border-[#ff7a1a]'
                      : 'bg-white border-[#ede7e3] hover:border-[#ffb68e]'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-[24px] ${
                      isSelected ? 'bg-white' : 'bg-[#f9f2ef]'
                    }`}
                  >
                    {opt.emoji}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="font-display text-[17px] leading-[22px] font-semibold text-[#1d1b19]">
                      {opt.title}
                    </div>
                    <div className="text-[14px] leading-[20px] text-[#584236] mt-0.5">
                      {opt.subtitle}
                    </div>
                  </div>

                  <span
                    className={`material-symbols-outlined text-[22px] shrink-0 ${
                      isSelected
                        ? 'text-[#ff7a1a] material-symbols-filled'
                        : 'text-[#e0c0b1]'
                    }`}
                  >
                    {isSelected ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                </button>
              );
            })}
          </div>
        </main>

        {/* Bottom Sticky Pill Button */}
        <footer className="sticky bottom-0 w-full bg-white/90 backdrop-blur-xl px-5 md:px-10 pt-3 pb-7 shadow-[0_-8px_24px_rgba(29,27,25,0.04)] z-20">
          <button
            type="button"
            onClick={handleNext}
            className="w-full h-[52px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[15px] flex items-center justify-center gap-2 spring-tap shadow-md cursor-pointer"
          >
            <span>{isLast ? 'Reveal My Archetype' : 'Next Question'}</span>
            <span className="material-symbols-outlined text-[20px]">
              arrow_forward
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
};
