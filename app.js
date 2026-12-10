const DATA_URL = "./data/season.json";

const standingsElement = document.querySelector("#standings");
const matchupsElement = document.querySelector("#matchups");
const draftOrderElement = document.querySelector("#draft-order");
const draftUpdatedElement = document.querySelector("#draft-updated-at");
const weekSelect = document.querySelector("#week-select");
const updatedElement = document.querySelector("#updated-at");
const statusElement = document.querySelector("#status");

let seasonData = null;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatPoints(value) {
  return Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

function getStandings(weeks, selectedWeek) {
  const records = new Map();

  for (const week of weeks) {
    if (week.week > selectedWeek || week.week > 14) continue;

    for (const matchup of week.matchups) {
      for (const team of [matchup.away, matchup.home]) {
        if (!records.has(String(team.id))) {
          records.set(String(team.id), {
            id: String(team.id),
            name: team.name,
            wins: 0,
            losses: 0,
            ties: 0,
            pointsFor: 0
          });
        }
      }

      const away = records.get(String(matchup.away.id));
      const home = records.get(String(matchup.home.id));

      away.pointsFor += Number(matchup.away.optimum);
      home.pointsFor += Number(matchup.home.optimum);

      if (Number(matchup.away.optimum) > Number(matchup.home.optimum)) {
        away.wins++;
        home.losses++;
      } else if (Number(matchup.home.optimum) > Number(matchup.away.optimum)) {
        home.wins++;
        away.losses++;
      } else {
        away.ties++;
        home.ties++;
      }
    }
  }

  return [...records.values()].sort((a, b) =>
    b.wins - a.wins ||
    b.pointsFor - a.pointsFor ||
    a.name.localeCompare(b.name)
  );
}

function renderStandings(selectedWeek) {
  const standings = getStandings(seasonData.weeks, selectedWeek);

  const previousWeek = seasonData.weeks
    .filter(week =>
      week.week < selectedWeek &&
      week.week <= 14 &&
      Array.isArray(week.matchups) &&
      week.matchups.length > 0
    )
    .sort((a, b) => b.week - a.week)[0];

  const previousRanks = new Map();

  if (previousWeek) {
    getStandings(seasonData.weeks, previousWeek.week).forEach((team, index) => {
      previousRanks.set(team.id, index + 1);
    });
  }

  standingsElement.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Movement</th>
            <th>Team</th>
            <th>W</th>
            <th>L</th>
            <th>T</th>
            <th>Opt Pts For</th>
          </tr>
        </thead>
        <tbody>
          ${standings.map((team, index) => {
            const currentRank = index + 1;
            const previousRank = previousRanks.get(team.id);
            let movement = "—";
            let movementClass = "rank-same";

            if (previousRank !== undefined) {
              const difference = previousRank - currentRank;
              if (difference > 0) {
                movement = `▲ +${difference}`;
                movementClass = "rank-up";
              } else if (difference < 0) {
                movement = `▼ ${difference}`;
                movementClass = "rank-down";
              } else {
                movement = "— 0";
              }
            }

            return `
              <tr>
                <td>${currentRank}</td>
                <td><span class="rank-movement ${movementClass}">${movement}</span></td>
                <td class="team-name">${escapeHTML(team.name)}</td>
                <td>${team.wins}</td>
                <td>${team.losses}</td>
                <td>${team.ties}</td>
                <td>${formatPoints(team.pointsFor)}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderMatchups(selectedWeek) {
  const week = seasonData.weeks.find(
    item => item.week === selectedWeek && item.week <= 14
  );

  if (!week || !week.matchups.length) {
    matchupsElement.innerHTML = "<p>No results available for this week yet.</p>";
    return;
  }

  matchupsElement.innerHTML = `
    <div class="matchups-grid">
      ${week.matchups.map(matchup => {
        const away = matchup.away;
        const home = matchup.home;
        let winnerId = null;

        if (Number(away.optimum) > Number(home.optimum)) winnerId = away.id;
        if (Number(home.optimum) > Number(away.optimum)) winnerId = home.id;

        function renderTeam(team) {
          const result = winnerId === null
            ? "Tie"
            : winnerId === team.id ? "Win" : "Loss";
          const resultClass = winnerId === null
            ? "tie"
            : winnerId === team.id ? "win" : "loss";

          return `
            <div class="matchup-team">
              <div>
                <span class="team-name">${escapeHTML(team.name)}</span>
                <span class="result ${resultClass}">${result}</span>
              </div>
              <strong>${formatPoints(team.optimum)}</strong>
            </div>
          `;
        }

        return `
          <article class="matchup-card">
            ${renderTeam(away)}
            ${renderTeam(home)}
          </article>
        `;
      }).join("")}
    </div>
  `;
}


/* Conservative mathematical guarantees: unknown future scores/tiebreakers
   may go either way. Never mark a team based on projected rank alone. */
function getDraftStatus(fleaTeams, optimumById, latestWeek) {
  const eliminated = new Map(), clinched = new Map();
  if (fleaTeams.length !== 14 || optimumById.size !== 14 ||
      !Number.isInteger(latestWeek) || latestWeek < 1 || latestWeek > 14 ||
      !fleaTeams.every(t => t.wins + t.losses + t.ties === latestWeek) ||
      !fleaTeams.every(t => {
        const o = optimumById.get(String(t.id));
        return o && o.wins + o.losses + o.ties === latestWeek;
      })) return { eliminated, clinched };
  const remaining = 14 - latestWeek;
  if (remaining === 0) {
    const bottom = fleaTeams.filter(t => t.rank > 6);
    if (bottom.length !== 8 || new Set(fleaTeams.map(t => t.rank)).size !== 14)
      return { eliminated, clinched };
    bottom.sort((a,b) => optimumById.get(String(b.id)).optimumRank -
                        optimumById.get(String(a.id)).optimumRank);
    bottom.forEach((t,i) => {
      eliminated.set(String(t.id), "Eliminated: finished #" + t.rank + " in the final Fleaflicker standings, outside the six playoff places.");
      clinched.set(String(t.id), {pick:i+1, reason:"Clinched draft pick " + (i+1) + ": regular season complete; final non-playoff Optimum Points Record order."});
    });
    return { eliminated, clinched };
  }
  const realMin = t => t.wins + t.ties / 2;
  const realMax = t => realMin(t) + remaining;
  // Enumerate all six-team playoff sets not ruled out by record bounds.
  // This includes impossible combinations on purpose: ignoring schedule
  // dependencies and unknown tiebreakers can only withhold a guarantee.
  const possibleBottom = [];
  function visit(i, top, bottom) {
    if (top.length > 6 || bottom.length > 8) return;
    if (i === fleaTeams.length) {
      if (top.length === 6 && bottom.length === 8 &&
          Math.min(...top.map(realMax)) >= Math.max(...bottom.map(realMin)))
        possibleBottom.push(bottom);
      return;
    }
    visit(i+1, [...top,fleaTeams[i]], bottom);
    visit(i+1, top, [...bottom,fleaTeams[i]]);
  }
  visit(0, [], []);
  if (!possibleBottom.length) return { eliminated, clinched };
  for (const team of fleaTeams) {
    const id = String(team.id);
    if (!possibleBottom.every(group => group.includes(team))) continue;
    const ahead = fleaTeams.filter(t => t !== team && realMin(t) > realMax(team)).length;
    eliminated.set(id, "Eliminated: even winning all " + remaining +
      " remaining game(s), at least " + ahead + " teams finish with a strictly better Fleaflicker record.");
    const own = optimumById.get(id);
    let low = 8, high = 1;
    for (const group of possibleBottom) {
      const others = group.filter(t => t !== team).map(t => optimumById.get(String(t.id)));
      const minPick = 1 + others.filter(o => o.wins + remaining < own.wins).length;
      const maxPick = 1 + others.filter(o => o.wins <= own.wins + remaining).length;
      low = Math.min(low, minPick);
      high = Math.max(high, maxPick);
    }
    if (low === high) clinched.set(id, {
      pick:low, reason:"Clinched draft pick " + low +
        ": every possible remaining record and unresolved tiebreaker leaves this team at pick " + low + "."
    });
  }
  return { eliminated, clinched };
}

function draftMarker(symbol, reason) {
  return reason ? '<button type="button" class="draft-marker draft-marker-' + symbol +
    '" data-draft-reason="' + escapeHTML(reason) + '" title="' + escapeHTML(reason) +
    '" aria-label="' + escapeHTML(reason) + '" aria-expanded="false">' + symbol + '</button>' : "";
}

let activeDraftMarker = null;
const draftTooltip = document.createElement("div");
draftTooltip.id = "draft-status-tooltip";
draftTooltip.setAttribute("role", "tooltip");
draftTooltip.hidden = true;
document.body.appendChild(draftTooltip);

function closeDraftTooltip() {
  if (activeDraftMarker) {
    activeDraftMarker.setAttribute("aria-expanded", "false");
    activeDraftMarker.removeAttribute("aria-describedby");
  }
  activeDraftMarker = null;
  draftTooltip.hidden = true;
}

document.addEventListener("click", event => {
  const marker = event.target.closest("button[data-draft-reason]");
  if (!marker || marker === activeDraftMarker) {
    closeDraftTooltip();
    return;
  }
  closeDraftTooltip();
  activeDraftMarker = marker;
  draftTooltip.textContent = marker.dataset.draftReason;
  draftTooltip.hidden = false;
  marker.setAttribute("aria-expanded", "true");
  marker.setAttribute("aria-describedby", draftTooltip.id);
  const rect = marker.getBoundingClientRect();
  const width = draftTooltip.offsetWidth;
  const height = draftTooltip.offsetHeight;
  draftTooltip.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8)) + "px";
  draftTooltip.style.top = Math.max(8, rect.bottom + height + 8 <= window.innerHeight ? rect.bottom + 8 : rect.top - height - 8) + "px";
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeDraftTooltip();
});
window.addEventListener("resize", closeDraftTooltip);
window.addEventListener("scroll", closeDraftTooltip, true);

function renderDraftOrder() {
  closeDraftTooltip();
  const leagueStandings = seasonData.fleaflickerStandings;
  const fleaTeams = leagueStandings?.teams;
  const latestAvailableWeek = Math.max(
    ...seasonData.weeks
      .filter(week => week.week <= 14 && Array.isArray(week.matchups) && week.matchups.length > 0)
      .map(week => Number(week.week))
  );

  if (!Array.isArray(fleaTeams) || fleaTeams.length !== 14) {
    draftOrderElement.innerHTML =
      "<p>Current Fleaflicker standings are not available yet. They will appear after the next data refresh.</p>";
    draftUpdatedElement.textContent = "";
    return;
  }

  const optimumStandings = getStandings(seasonData.weeks, latestAvailableWeek);
  const optimumById = new Map(
    optimumStandings.map((team, index) => [
      String(team.id),
      { ...team, optimumRank: index + 1 }
    ])
  );

  const { eliminated, clinched } = getDraftStatus(fleaTeams, optimumById, latestAvailableWeek);

  // Fleaflicker ranks 1–6 are playoff teams; their draft positions are decided in the playoffs.
  const playoffTeams = fleaTeams
    .filter(team => Number(team.rank) <= 6)
    .sort((a, b) => Number(a.rank) - Number(b.rank));

  // The eight non-playoff teams receive draft picks by Optimum Points Record.
  const nonPlayoffTeams = fleaTeams
    .filter(team => Number(team.rank) > 6)
    .map(team => {
      const optimum = optimumById.get(String(team.id));
      return {
        ...team,
        optimum: optimum ?? null
      };
    });

  if (nonPlayoffTeams.length !== 8) {
    draftOrderElement.innerHTML =
      "<p>Could not identify exactly eight non-playoff teams from Fleaflicker standings.</p>";
    draftUpdatedElement.textContent = "";
    return;
  }

  // Worst Optimum Points Record receives Pick 1; total Optimum Points For breaks ties.
  nonPlayoffTeams.sort((a, b) => {
    if (!a.optimum && !b.optimum) return Number(b.rank) - Number(a.rank);
    if (!a.optimum) return -1;
    if (!b.optimum) return 1;
    return b.optimum.optimumRank - a.optimum.optimumRank;
  });

  draftOrderElement.innerHTML = `
    <div class="draft-order-heading">
      <h3>Projected draft order</h3>
      <p class="data-note draft-marker-legend"><span class="draft-marker draft-marker-x">x</span> Clinched draft pick &nbsp; <span class="draft-marker draft-marker-z">z</span> Eliminated from playoff contention</p>
      <p class="playoff-explanation">The eight teams outside the Fleaflicker playoff places receive Picks 1–8, ordered by Optimum Points Record. The worst record receives Pick 1; total Optimum Points For is the tiebreaker.</p>
    </div>
    <div class="table-wrap">
      <table class="draft-table">
        <thead>
          <tr>
            <th>Draft pick</th>
            <th>Team</th>
            <th>Optimum Points Record</th>
            <th>Opt Pts For</th>
          </tr>
        </thead>
        <tbody>
          ${nonPlayoffTeams.map((team, index) => `
            <tr>
              <td class="pick-number">${index + 1}${clinched.get(String(team.id))?.pick === index + 1 ? draftMarker("x", clinched.get(String(team.id)).reason) : ""}</td>
              <td class="draft-team">${escapeHTML(team.name)}${draftMarker("z", eliminated.get(String(team.id)))}</td>
              <td>${team.optimum
                ? `${team.optimum.wins}-${team.optimum.losses}-${team.optimum.ties}`
                : "—"}</td>
              <td>${team.optimum
                ? formatPoints(team.optimum.pointsFor)
                : "—"}</td>
            </tr>
          `).join("")}
          <tr class="playoff-appendix-heading">
            <td colspan="4">
              <strong>Playoff teams · draft position determined by playoff finish</strong>
              <span>These teams are shown for completeness only. Their draft spots are decided in the playoffs, not by Optimum Points Record.</span>
            </td>
          </tr>
          ${[...playoffTeams].sort((a, b) => Number(b.rank) - Number(a.rank)).map(team => `
            <tr class="playoff-appendix-row">
              <td class="playoff-pick">TBD</td>
              <td class="draft-team">${escapeHTML(team.name)}${draftMarker("z", eliminated.get(String(team.id)))}</td>
              <td colspan="2"><span class="playoff-determined">Determined by playoff finish</span></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;

  draftUpdatedElement.textContent = leagueStandings.updatedAt
    ? `Fleaflicker standings last refreshed: ${new Date(leagueStandings.updatedAt).toLocaleString()}`
    : "";
}

function render() {
  const selectedWeek = Number(weekSelect.value);
  renderStandings(selectedWeek);
  renderMatchups(selectedWeek);
  renderDraftOrder();
}

async function loadData() {
  statusElement.textContent = "Loading season data…";

  try {
    const response = await fetch(`${DATA_URL}?v=${Date.now()}`);

    if (!response.ok) {
      throw new Error(`Could not load season data (${response.status}).`);
    }

    seasonData = await response.json();

    if (!Array.isArray(seasonData.weeks)) {
      throw new Error("Season data has an invalid format.");
    }

    const availableWeeks = seasonData.weeks
      .filter(week =>
        week.week <= 14 &&
        Array.isArray(week.matchups) &&
        week.matchups.length > 0
      )
      .sort((a, b) => a.week - b.week);

    weekSelect.innerHTML = availableWeeks.map(week => `
      <option value="${week.week}">Week ${week.week}</option>
    `).join("");

    if (availableWeeks.length === 0) {
      throw new Error("No weekly results are available yet.");
    }

    weekSelect.value = String(availableWeeks[availableWeeks.length - 1].week);

    updatedElement.textContent = seasonData.updatedAt
      ? new Date(seasonData.updatedAt).toLocaleString()
      : "Not available";

    render();
    statusElement.textContent = "";
  } catch (error) {
    console.error(error);
    statusElement.textContent =
      "Season data could not be loaded. The data file may not have been created yet.";
  }
}

weekSelect.addEventListener("change", render);
loadData();
