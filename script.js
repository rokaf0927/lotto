document.addEventListener('DOMContentLoaded', () => {
    const generateBtn = document.getElementById('generate-btn');
    const resultContainer = document.getElementById('result');
    const pastDataContainer = document.getElementById('past-data-container');

    const LOTTO_API_URL = 'https://www.dhlottery.co.kr/lt645/selectPstLt645Info.do?srchLtEpsd=all';
    const RECENT_ROUNDS = 52;
    const MAX_ATTEMPTS = 5000;

    let lottoData = [];
    let stats = null;
    let previousRecommendation = '';

    async function loadLottoHistory() {
        try {
            const response = await fetch(LOTTO_API_URL);
            if (!response.ok) {
                throw new Error(`동행복권 응답 오류: ${response.status} ${response.statusText}`);
            }

            const payload = await response.json();
            const list = payload && payload.data && payload.data.list;
            if (!Array.isArray(list) || list.length === 0) {
                throw new Error('동행복권에서 당첨번호 목록을 받지 못했습니다.');
            }

            lottoData = parseLottoHistory(list);
            if (lottoData.length === 0) {
                throw new Error('처리할 수 있는 당첨번호가 없습니다.');
            }

            stats = analyzeHistory(lottoData);
            displayPastData(lottoData);
            generateBtn.disabled = false;
            resultContainer.innerHTML = '';
        } catch (error) {
            console.error('당첨번호 조회 중 오류:', error);
            pastDataContainer.innerHTML = '';
            const message = document.createElement('p');
            message.style.color = 'red';
            message.textContent = error.message;
            pastDataContainer.appendChild(message);
            generateBtn.disabled = true;
        }
    }

    function parseLottoHistory(list) {
        const parsedData = list.map((item) => {
            const round = Number(item.ltEpsd);
            const winNums = [1, 2, 3, 4, 5, 6].map((index) => Number(item[`tm${index}WnNo`]));
            const bonusNum = Number(item.bnsWnNo);

            if (!Number.isInteger(round) || winNums.some((num) => !Number.isInteger(num)) || !Number.isInteger(bonusNum)) {
                return null;
            }

            return {
                round,
                win_nums: winNums.sort((a, b) => a - b),
                bonus_num: bonusNum
            };
        }).filter(Boolean);

        return parsedData.sort((a, b) => b.round - a.round);
    }

    // ---------- 데이터 분석 (로드 시 1회) ----------
    function percentile(sortedArr, p) {
        const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.round((sortedArr.length - 1) * p)));
        return sortedArr[idx];
    }

    function analyzeHistory(data) {
        // 1) 번호별 전체/최근 출현 빈도 -> 가중치 (평균 대비 비율을 섞고 sqrt로 완화)
        const overall = Array(46).fill(0);
        const recent = Array(46).fill(0);
        data.forEach((round, i) => {
            round.win_nums.forEach((num) => {
                overall[num] += 1;
                if (i < RECENT_ROUNDS) recent[num] += 1;
            });
        });
        const overallMean = (data.length * 6) / 45;
        const recentMean = (Math.min(data.length, RECENT_ROUNDS) * 6) / 45;
        const weights = Array(46).fill(0);
        for (let n = 1; n <= 45; n++) {
            const blended = 0.5 * (overall[n] / overallMean) + 0.5 * (recent[n] / recentMean);
            weights[n] = Math.sqrt(Math.max(blended, 0.1));
        }

        // 2) 합계 범위 (10~90 백분위)
        const sums = data.map((r) => r.win_nums.reduce((a, b) => a + b, 0)).sort((a, b) => a - b);
        const sumMin = percentile(sums, 0.10);
        const sumMax = percentile(sums, 0.90);

        // 3) 홀수 개수 분포 중 출현율 10% 이상인 값만 허용
        const oddCounts = Array(7).fill(0);
        data.forEach((r) => {
            oddCounts[r.win_nums.filter((n) => n % 2 === 1).length] += 1;
        });
        const allowedOdd = new Set();
        oddCounts.forEach((c, k) => {
            if (c / data.length >= 0.10) allowedOdd.add(k);
        });

        return { weights, sumMin, sumMax, allowedOdd };
    }

    // ---------- 조합 필터 ----------
    function maxConsecutiveRun(numbers) {
        let best = 1;
        let run = 1;
        for (let i = 1; i < numbers.length; i++) {
            run = numbers[i] === numbers[i - 1] + 1 ? run + 1 : 1;
            best = Math.max(best, run);
        }
        return best;
    }

    function isArithmeticSequence(numbers) {
        const diff = numbers[1] - numbers[0];
        return numbers.every((n, i) => i === 0 || n - numbers[i - 1] === diff);
    }

    function passesFilters(numbers) {
        const sum = numbers.reduce((a, b) => a + b, 0);
        if (sum < stats.sumMin || sum > stats.sumMax) return false;

        const oddCount = numbers.filter((n) => n % 2 === 1).length;
        if (!stats.allowedOdd.has(oddCount)) return false;

        // 연속 번호는 최대 2개까지
        if (maxConsecutiveRun(numbers) > 2) return false;

        // 같은 끝자리 4개 이상 제외
        const lastDigits = new Map();
        numbers.forEach((n) => lastDigits.set(n % 10, (lastDigits.get(n % 10) || 0) + 1));
        if (Math.max(...lastDigits.values()) >= 4) return false;

        // 등차수열 제외 (다른 구매자와 겹치기 쉬운 패턴)
        if (isArithmeticSequence(numbers)) return false;

        // 생일 번호(1~31)에 쏠린 조합 제외: 32 이상이 최소 2개
        if (numbers.filter((n) => n >= 32).length < 2) return false;

        // 저(1~22)/고(23~45) 균형: 한쪽이 5개 이상이면 제외
        const low = numbers.filter((n) => n <= 22).length;
        if (low <= 1 || low >= 5) return false;

        return true;
    }

    // ---------- 추천 ----------
    function drawWeighted() {
        const picked = [];
        const available = Array.from({ length: 45 }, (_, i) => i + 1);

        while (picked.length < 6) {
            const total = available.reduce((t, n) => t + stats.weights[n], 0);
            let r = Math.random() * total;
            let chosenIdx = available.length - 1;
            for (let i = 0; i < available.length; i++) {
                r -= stats.weights[available[i]];
                if (r < 0) {
                    chosenIdx = i;
                    break;
                }
            }
            picked.push(available[chosenIdx]);
            available.splice(chosenIdx, 1);
        }
        return picked.sort((a, b) => a - b);
    }

    function createRecommendedNumbers(previousNumbers) {
        let lastCandidate = null;
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const numbers = drawWeighted();
            lastCandidate = numbers;
            if (numbers.join(',') === previousNumbers) continue;
            if (passesFilters(numbers)) return numbers;
        }
        return lastCandidate;
    }

    generateBtn.addEventListener('click', () => {
        if (lottoData.length === 0 || !stats) {
            resultContainer.textContent = '데이터를 먼저 불러와야 합니다.';
            resultContainer.style.color = 'red';
            return;
        }
        resultContainer.style.color = '';

        const recommendedNumbers = createRecommendedNumbers(previousRecommendation);
        previousRecommendation = recommendedNumbers.join(',');
        generateBtn.textContent = '새로운 번호 추천';
        displayRecommendedNumbers(recommendedNumbers);
        displayPastData(lottoData);
    });

    function displayPastData(data) {
        const dataCopy = [...data];

        for (let i = dataCopy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [dataCopy[i], dataCopy[j]] = [dataCopy[j], dataCopy[i]];
        }

        const randomData = dataCopy.slice(0, 10);

        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th>회차</th>
                    <th>당첨 번호</th>
                    <th>보너스</th>
                </tr>
            </thead>
            <tbody>
                ${randomData.map((round) => `
                    <tr>
                        <td>${round.round}</td>
                        <td>${round.win_nums.join(', ')}</td>
                        <td>${round.bonus_num}</td>
                    </tr>
                `).join('')}
            </tbody>
        `;
        pastDataContainer.innerHTML = '';
        pastDataContainer.appendChild(table);
    }

    function displayRecommendedNumbers(numbers) {
        resultContainer.innerHTML = '';
        numbers.forEach((num) => {
            const ball = document.createElement('div');
            ball.className = 'lotto-ball';
            ball.textContent = num;
            resultContainer.appendChild(ball);
        });

        const sum = numbers.reduce((a, b) => a + b, 0);
        const oddCount = numbers.filter((n) => n % 2 === 1).length;
        const info = document.createElement('div');
        info.style.cssText = 'width:100%;margin-top:10px;font-size:14px;color:#666;';
        info.textContent = `합계 ${sum} · 홀 ${oddCount} / 짝 ${6 - oddCount}`;
        resultContainer.appendChild(info);
    }

    loadLottoHistory();
});
