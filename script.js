document.addEventListener('DOMContentLoaded', () => {
    const generateBtn = document.getElementById('generate-btn');
    const resultContainer = document.getElementById('result');
    const pastDataContainer = document.getElementById('past-data-container');

    const LOTTO_API_URL = 'https://www.dhlottery.co.kr/lt645/selectPstLt645Info.do?srchLtEpsd=all';

    let lottoData = [];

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

            displayPastData(lottoData);
            generateBtn.disabled = false;
            resultContainer.innerHTML = '';
        } catch (error) {
            console.error('당첨번호 조회 중 오류:', error);
            pastDataContainer.innerHTML = `<p style="color: red;">${error.message}</p>`;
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

    generateBtn.addEventListener('click', () => {
        if (lottoData.length === 0) {
            resultContainer.innerHTML = `<p style="color: red;">데이터를 먼저 불러와야 합니다.</p>`;
            return;
        }

        const positionCounts = Array(6).fill(null).map(() => new Map());

        lottoData.forEach((round) => {
            round.win_nums.forEach((num, index) => {
                if (index < 6) {
                    const counts = positionCounts[index];
                    counts.set(num, (counts.get(num) || 0) + 1);
                }
            });
        });

        const recommendedNumbers = [];
        const usedNumbers = new Set();

        for (let i = 0; i < 6; i++) {
            const sortedByCount = [...positionCounts[i].entries()].sort((a, b) => b[1] - a[1]);

            let foundNumber = false;
            for (const [num] of sortedByCount) {
                if (!usedNumbers.has(num)) {
                    recommendedNumbers.push(num);
                    usedNumbers.add(num);
                    foundNumber = true;
                    break;
                }
            }

            if (!foundNumber) {
                for (let num = 1; num <= 45; num++) {
                    if (!usedNumbers.has(num)) {
                        recommendedNumbers.push(num);
                        usedNumbers.add(num);
                        break;
                    }
                }
            }
        }

        displayRecommendedNumbers(recommendedNumbers.sort((a, b) => a - b));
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
    }

    loadLottoHistory();
});
