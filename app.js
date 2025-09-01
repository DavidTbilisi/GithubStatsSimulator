const { createApp, reactive, computed, ref, onMounted, watch } = Vue;

createApp({
  setup() {
    // Use medians and weights matching the reference calculateRank function
    const metrics = reactive([
      // commits: median 250 YTD, 1000 all-time, weight 2
      { key: 'commits', label: 'Commits', value: 339, min: 0, max: 2000, medianYTD: 250, medianAll: 1000, weight: 2 },
      // prs: median 50, weight 3
      { key: 'prs', label: 'PRs', value: 90, min: 0, max: 500, median: 50, weight: 3 },
      // issues: median 25, weight 1
      { key: 'issues', label: 'Issues', value: 47, min: 0, max: 500, median: 25, weight: 1 },
      // reviews: median 2, weight 1 (not exposed in UI, placeholder)
      { key: 'reviews', label: 'Reviews', value: 0, min: 0, max: 1000, median: 2, weight: 1 },
      // stars: median 50, weight 4
      { key: 'stars', label: 'Stars', value: 15, min: 0, max: 1000, median: 50, weight: 4 },
      // followers: median 10, weight 1
      { key: 'followers', label: 'Followers', value: 12, min: 0, max: 10000, median: 10, weight: 1 },
    ]);

  // Top-level refs for compatibility with the original template
  const commits = ref(metrics.find(m=>m.key==='commits').value);
  const prs = ref(metrics.find(m=>m.key==='prs').value);
  const issues = ref(metrics.find(m=>m.key==='issues').value);
  const stars = ref(metrics.find(m=>m.key==='stars').value);
  const followers = ref(metrics.find(m=>m.key==='followers').value);

  // Chart container refs
  const commitsChart = ref(null);
  const prsChart = ref(null);
  const issuesChart = ref(null);
  const starsChart = ref(null);
  const followersChart = ref(null);
  const chartStatus = ref('loading...');

  // Static range configuration for all charts
  const useStaticRange = ref(true);
  const staticRangeMax = ref(10000);

    // Keep metrics and top-level refs in sync
    function syncToMetrics() {
      for (const m of metrics) {
        if (m.key === 'commits') m.value = commits.value;
        if (m.key === 'prs') m.value = prs.value;
        if (m.key === 'issues') m.value = issues.value;
        if (m.key === 'stars') m.value = stars.value;
        if (m.key === 'followers') m.value = followers.value;
      }
    }
    function syncFromMetrics() {
      for (const m of metrics) {
        if (m.key === 'commits') commits.value = m.value;
        if (m.key === 'prs') prs.value = m.value;
        if (m.key === 'issues') issues.value = m.value;
        if (m.key === 'stars') stars.value = m.value;
        if (m.key === 'followers') followers.value = m.value;
      }
    }

    // keep metrics and top-level refs in sync
    watch([commits, prs, issues, stars, followers], () => syncToMetrics());
    watch(metrics, () => syncFromMetrics(), { deep: true });

    // Google Charts loader & drawing
    function loadGoogleCharts() {
      console.log('[app] loadGoogleCharts');
      if (window.google && window.google.charts) {
        console.log('[app] google.charts already present — loading');
        chartStatus.value = 'google charts present — loading';
        window.google.charts.load('current', { packages: ['corechart'] });
        window.google.charts.setOnLoadCallback(() => {
          console.log('[app] google charts ready (callback)');
          chartStatus.value = 'google charts ready';
          drawAllCharts();
        });
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://www.gstatic.com/charts/loader.js';
      s.onload = () => {
        console.log('[app] loader.js loaded');
        chartStatus.value = 'loader.js loaded';
        if (window.google && window.google.charts) {
          window.google.charts.load('current', { packages: ['corechart'] });
          window.google.charts.setOnLoadCallback(() => {
            console.log('[app] google charts ready (onload)');
            chartStatus.value = 'google charts ready';
            drawAllCharts();
          });
        } else {
          // fallback poll
          chartStatus.value = 'loader loaded — waiting for google';
          waitForGoogleCharts();
        }
      };
      s.onerror = (e) => { console.error('[app] failed to load Google Charts loader.js', e); chartStatus.value = 'failed to load loader.js'; };
      document.head.appendChild(s);

      // safety poll in case setOnLoadCallback isn't reached
      waitForGoogleCharts();
    }

    function waitForGoogleCharts(attempts = 0) {
  if (window.google && window.google.charts && window.google.visualization) {
        try {
          window.google.charts.load('current', { packages: ['corechart'] });
          window.google.charts.setOnLoadCallback(() => {
            console.log('[app] google charts ready (poll)');
    chartStatus.value = 'google charts ready (poll)';
    drawAllCharts();
          });
          return;
        } catch (err) {
          console.warn('[app] waitForGoogleCharts error', err);
        }
      }
      if (attempts > 20) {
        console.error('[app] google charts not available after polling');
        chartStatus.value = 'google charts unavailable';
  // draw fallback visuals so UI isn't empty
  drawFallbackCharts();
  return;
      }
      setTimeout(() => waitForGoogleCharts(attempts + 1), 250);
    }

    function getMetricByKey(key) {
      return metrics.find(m => m.key === key);
    }

    function drawAllCharts() {
      drawChart('commits', commitsChart, true);
      drawChart('prs', prsChart);
      drawChart('issues', issuesChart);
      drawChart('stars', starsChart, false, true);
      drawChart('followers', followersChart, false, true);
    }

    function drawChart(key, containerRef, isCommits = false, isLog = false) {
      if (!containerRef || !containerRef.value) return;
      if (!window.google || !window.google.visualization) return;

      const metric = getMetricByKey(key);
      if (!metric) return;

  // Determine max range based on configuration
  let max, medianVal;
  if (useStaticRange.value) {
    max = staticRangeMax.value;
    medianVal = metric.median || metric.medianYTD || 50;
    if (key === 'commits') medianVal = allCommits.value ? metric.medianAll : metric.medianYTD;
  } else {
    // use fixed multiples-of-median ranges per metric for stable charts
    const DEFAULT_MAX_MULTIPLES = {
      commits: 4,
      prs: 6,
      issues: 6,
      stars: 6,
      followers: 6,
    };
    medianVal = metric.median || metric.medianYTD || 50;
    if (key === 'commits') medianVal = allCommits.value ? metric.medianAll : metric.medianYTD;
    max = (DEFAULT_MAX_MULTIPLES[key] || 6) * medianVal; // convert to absolute value
  }
  
  const steps = 100;
  const data = new google.visualization.DataTable();
  data.addColumn('number', 'x');
  data.addColumn('number', 'distribution');
  // user point series (point only)
  data.addColumn('number', 'you');
  // tooltip and annotation for the user point
  data.addColumn({ type: 'string', role: 'tooltip' });
  data.addColumn({ type: 'string', role: 'annotation' });

      // median selection (commits may depend on allCommits)
      let median = metric.median || metric.medianYTD || 50;
      if (key === 'commits') median = allCommits.value ? metric.medianAll : metric.medianYTD;

      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * max; // absolute x value
        let normX;
        if (useStaticRange.value) {
          normX = x / Math.max(medianVal, 1); // normalized by median for CDF calculation
        } else {
          normX = x / Math.max(medianVal, 1); // same calculation for backward compatibility
        }
        let y = 0;
        if (isLog) y = cdfLogNormal(normX, 1);
        else y = cdfExponential(normX, 1);
        // user point only at exact value (may not hit exactly due to float), we'll add guaranteed point later
  const userPoint = null;
  // distribution row: no tooltip/annotation
  data.addRow([x, y, userPoint, null, null]);
      }
  // ensure a definite user-point row so marker shows at metric.value position
  let userX = metric.value;
  // clamp to chart range
  userX = Math.max(0, Math.min(max, userX));
  let userNorm = metric.value / Math.max(medianVal, 1);
  const userY = isLog ? cdfLogNormal(userNorm, 1) : cdfExponential(userNorm, 1);
  const tooltip = `${metric.label}: ${metric.value}${useStaticRange.value ? '' : ` — ${userNorm.toFixed(2)}× median`}\nCDF ${(userY*100).toFixed(1)}%`;
  const annotation = `${Math.round(userY*100)}%`;
  // user row with tooltip and annotation
  data.addRow([userX, null, userY, tooltip, annotation]);

      // compute hAxis ticks and labels based on range type
      let ticks, hAxisTitle;
      if (useStaticRange.value) {
        // Generate reasonable ticks for static range
        const tickCount = 5;
        ticks = [];
        for (let i = 0; i <= tickCount; i++) {
          ticks.push((i / tickCount) * max);
        }
        hAxisTitle = `Absolute value (0 to ${max})`;
      } else {
        // Original median-multiple ticks
        const rawTicks = [0, 0.5, 1, 2, 4].map(t => Math.round(t * 100) / 100 * max);
        ticks = Array.from(new Set(rawTicks.filter(v => v <= max))).sort((a,b)=>a-b);
        hAxisTitle = 'Multiples of median (× median)';
      }
      
      const options = {
        legend: { position: 'none' },
        series: { 0: { color: '#6ea8fe' }, 1: { color: '#4ade80', pointSize: 8, lineWidth: 0 } },
        tooltip: { isHtml: false },
        hAxis: { title: hAxisTitle, ticks, viewWindow: { min: 0, max } },
        vAxis: { title: 'CDF (0..1)', ticks: [0, 0.25, 0.5, 0.75, 1], viewWindow: { min: 0, max: 1 } },
        height: 220,
        chartArea: { left: 50, right: 20, top: 10, bottom: 50 },
        crosshair: { trigger: 'both', orientation: 'vertical' },
        focusTarget: 'category'
      };

      const chart = new google.visualization.LineChart(containerRef.value);
      chart.draw(data, options);
    }

    // Simple SVG fallback renderer for environments where Google Charts isn't available
    function drawFallbackCharts() {
      try {
        drawFallback('commits', commitsChart, true);
        drawFallback('prs', prsChart);
        drawFallback('issues', issuesChart);
        drawFallback('stars', starsChart, false, true);
        drawFallback('followers', followersChart, false, true);
        chartStatus.value = chartStatus.value || 'fallback drawn';
      } catch (err) {
        console.error('[app] drawFallbackCharts error', err);
      }
    }

    function drawFallback(key, containerRef, isCommits = false, isLog = false) {
      if (!containerRef || !containerRef.value) return;
      const metric = getMetricByKey(key);
      if (!metric) return;

      const w = containerRef.value.clientWidth || 600;
      const h = containerRef.value.clientHeight || 200;
      const padding = 12;
      let medianVal = metric.median || metric.medianYTD || 50;
      let median = metric.median || metric.medianYTD || 50;
      if (key === 'commits') {
        medianVal = allCommits.value ? metric.medianAll : metric.medianYTD;
        median = medianVal;
      }
      
      // Determine max range based on configuration
      let max;
      if (useStaticRange.value) {
        max = staticRangeMax.value;
      } else {
        const DEFAULT_MAX_MULTIPLES = {
          commits: 4,
          prs: 6,
          issues: 6,
          stars: 6,
          followers: 6,
        };
        max = (DEFAULT_MAX_MULTIPLES[key] || 6) * medianVal;
      }

      const steps = 100;
      const points = [];
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * max; // absolute x value
        let normX;
        if (useStaticRange.value) {
          normX = x / Math.max(medianVal, 1); // normalized by median for CDF calculation
        } else {
          normX = x / Math.max(medianVal, 1); // same calculation for backward compatibility
        }
        const y = isLog ? cdfLogNormal(normX, 1) : cdfExponential(normX, 1);
        const px = padding + (i / steps) * (w - padding * 2);
        const py = h - padding - y * (h - padding * 2);
        points.push([px, py]);
      }

      let userX = metric.value;
      userX = Math.max(0, Math.min(max, userX));
      let userNorm = metric.value / Math.max(medianVal,1);
      const userPx = padding + (Math.min(userX, max) / max) * (w - padding * 2);
      const userPy = h - padding - (isLog ? cdfLogNormal(userNorm, 1) : cdfExponential(userNorm, 1)) * (h - padding * 2);

      // draw gridlines (horizontal) and tick labels for x and y
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

      // horizontal gridlines and y labels
      const yTicks = [0, 0.25, 0.5, 0.75, 1];
      yTicks.forEach(t => {
        const py = h - padding - t * (h - padding * 2);
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', padding);
        line.setAttribute('x2', w - padding);
        line.setAttribute('y1', py);
        line.setAttribute('y2', py);
        line.setAttribute('stroke', 'rgba(255,255,255,0.04)');
        line.setAttribute('stroke-width', '1');
        svg.appendChild(line);
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('x', 8);
        label.setAttribute('y', py - 4);
        label.setAttribute('font-size', '11');
        label.setAttribute('fill', 'rgba(255,255,255,0.6)');
        label.textContent = t.toString();
        svg.appendChild(label);
      });

      // x ticks and labels based on range type
      let xTicks;
      if (useStaticRange.value) {
        // Generate reasonable ticks for static range
        const tickCount = 5;
        xTicks = [];
        for (let i = 0; i <= tickCount; i++) {
          xTicks.push((i / tickCount) * max);
        }
      } else {
        const rawTicks = [0, 0.5, 1, 2, 4].map(t => t * max);
        xTicks = Array.from(new Set(rawTicks.filter(v => v <= max))).sort((a,b)=>a-b);
      }
      
      xTicks.forEach(tx => {
        const px = padding + (tx / max) * (w - padding * 2);
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', px);
        line.setAttribute('x2', px);
        line.setAttribute('y1', padding);
        line.setAttribute('y2', h - padding);
        line.setAttribute('stroke', 'rgba(255,255,255,0.02)');
        line.setAttribute('stroke-width', '1');
        svg.appendChild(line);
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('x', px);
        label.setAttribute('y', h - 4);
        label.setAttribute('font-size', '11');
        label.setAttribute('fill', 'rgba(255,255,255,0.6)');
        label.setAttribute('text-anchor', 'middle');
        if (useStaticRange.value) {
          label.textContent = Math.round(tx).toString();
        } else {
          label.textContent = `${(tx).toString()}×`;
        }
        svg.appendChild(label);
      });

      // path for distribution
      const path = document.createElementNS(ns, 'path');
      const d = points.map((p, i) => (i === 0 ? `M ${p[0]} ${p[1]}` : `L ${p[0]} ${p[1]}`)).join(' ');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#6ea8fe');
      path.setAttribute('stroke-width', '2');
      svg.appendChild(path);

      // median vertical line (only show in non-static mode as reference)
      if (!useStaticRange.value) {
        const medianNorm = 1; // median shown at 1×
        const medianX = padding + (medianNorm / max) * (w - padding * 2);
        const medianLine = document.createElementNS(ns, 'line');
        medianLine.setAttribute('x1', medianX);
        medianLine.setAttribute('x2', medianX);
        medianLine.setAttribute('y1', padding);
        medianLine.setAttribute('y2', h - padding);
        medianLine.setAttribute('stroke', 'rgba(255,255,255,0.08)');
        medianLine.setAttribute('stroke-dasharray', '4 4');
        svg.appendChild(medianLine);
      }

      // user dot and annotation
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', userPx);
      dot.setAttribute('cy', userPy);
      dot.setAttribute('r', '6');
      dot.setAttribute('fill', '#4ade80');
      dot.setAttribute('stroke', '#06241a');
      dot.setAttribute('stroke-width', '1');
      svg.appendChild(dot);

      const ann = document.createElementNS(ns, 'text');
      ann.setAttribute('x', Math.min(w - padding - 40, userPx + 10));
      ann.setAttribute('y', Math.max(padding + 12, userPy - 8));
      ann.setAttribute('font-size', '12');
      ann.setAttribute('fill', '#fff');
      ann.setAttribute('font-weight', '700');
      if (useStaticRange.value) {
        ann.textContent = `${metric.label}: ${metric.value}`;
      } else {
        ann.textContent = `${metric.label}: ${metric.value} (${(userNorm).toFixed(2)}×)`;
      }
      svg.appendChild(ann);

  // Clear and append
  containerRef.value.innerHTML = '';
  containerRef.value.appendChild(svg);
    }

    // redraw on resize and when relevant inputs change
    window.addEventListener('resize', () => { if (window.google && window.google.charts) drawAllCharts(); });
    watch([() => metrics.map(m => m.value), () => allCommits.value, () => useStaticRange.value, () => staticRangeMax.value], () => { if (window.google && window.google.charts) drawAllCharts(); });

    onMounted(() => loadGoogleCharts());

    const allCommits = Vue.ref(false);

    function cdfExponential(x, median) {
      const lambda = Math.log(2) / Math.max(median, 1);
      return 1 - Math.exp(-lambda * x);
    }

    function cdfLogNormal(x, median) {
    // Use the simple saturating approximation from the reference: x / (1 + x)
    if (x <= 0) return 0;
    return x / (1 + x);
    }

    function erf(x) {
      const a1 =  0.254829592;
      const a2 = -0.284496736;
      const a3 =  1.421413741;
      const a4 = -1.453152027;
      const a5 =  1.061405429;
      const p  =  0.3275911;
      const sign = x < 0 ? -1 : 1;
      x = Math.abs(x);
      const t = 1.0/(1.0 + p*x);
      const y = 1.0 - ((((a5*t + a4)*t + a3)*t + a2)*t + a1)*t*Math.exp(-x*x);
      return sign*y;
    }

    // weighted sum of CDFs
    const score = computed(() => {
      let total = 0;
      for (const m of metrics) {
        let p = 0;
        if (m.key === 'stars' || m.key === 'followers') {
          // for stars/followers we use the log-normal-style CDF implementation
          p = cdfLogNormal(m.value / (m.median || m.medianYTD || 50), 1);
        } else if (m.key === 'commits') {
          const median = allCommits.value ? m.medianAll : m.medianYTD;
          // pass raw commits divided by median to match reference usage
          p = cdfExponential(m.value / median, 1);
        } else {
          // prs, issues, reviews use exponential CDF with value/median
          p = cdfExponential(m.value / (m.median || 40), 1);
        }
        total += p * (m.weight || 1);
      }
      return total;
    });

    // percentile as in reference: rank = 1 - weighted_average -> lower is better
    const percentile = computed(() => {
      const maxWeight = metrics.reduce((s,m)=>s+(m.weight||1),0);
      const weightedAvg = Math.min(1, score.value / maxWeight);
      const rank = Math.max(0, Math.min(1, 1 - weightedAvg));
      return rank;
    });

    // Derived UI helpers used in the original template
  const commitsMax = computed(() => 100000);

    const LEVELS = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C'];
    const THRESHOLDS = [1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
    const level = computed(() => {
      const rankPercent = percentile.value * 100; // rank * 100 as in reference
      const idx = THRESHOLDS.findIndex((t) => rankPercent <= t);
      return LEVELS[idx === -1 ? LEVELS.length - 1 : idx];
    });

    // ladder gradient stops must match CSS in style.css .ladder-bar
    const LADDER_STOPS = [
      { stop: 0 / 100, color: [52, 211, 153] },   // #34d399
      { stop: 12.5 / 100, color: [96, 165, 250] }, // #60a5fa
      { stop: 25 / 100, color: [129, 140, 248] },  // #818cf8
      { stop: 37.5 / 100, color: [167, 139, 250] },// #a78bfa
      { stop: 50 / 100, color: [245, 158, 11] },  // #f59e0b
      { stop: 62.5 / 100, color: [249, 115, 22] }, // #f97316
      { stop: 75 / 100, color: [251, 113, 133] }, // #fb7185
      { stop: 87.5 / 100, color: [244, 63, 94] },  // #f43f5e
      { stop: 100 / 100, color: [239, 68, 68] },  // #ef4444
    ];

    function lerp(a, b, t) {
      return a + (b - a) * t;
    }

    function interpColor(t) {
      // clamp
      const p = Math.max(0, Math.min(1, t));
      // find interval
      for (let i = 0; i < LADDER_STOPS.length - 1; i++) {
        const a = LADDER_STOPS[i];
        const b = LADDER_STOPS[i + 1];
        if (p >= a.stop && p <= b.stop) {
          const localT = (p - a.stop) / (b.stop - a.stop);
          const r = Math.round(lerp(a.color[0], b.color[0], localT));
          const g = Math.round(lerp(a.color[1], b.color[1], localT));
          const bl = Math.round(lerp(a.color[2], b.color[2], localT));
          return [r, g, bl];
        }
      }
      return LADDER_STOPS[LADDER_STOPS.length - 1].color;
    }

    function luminance([r, g, b]) {
      // relative luminance approximation
      const srgb = [r, g, b].map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
      return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
    }

    const badgeStyle = computed(() => {
      // percentile: lower is better (left = 0), but ladder stops are ordered S->C left->right
      const p = percentile.value; // 0..1
      // sample ladder color at position p
      const rgb = interpColor(p);
      const lum = luminance(rgb);
      // choose black or white text for contrast
      const textColor = lum > 0.55 ? '#000' : '#fff';
      return { background: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`, color: textColor };
    });

    function contribution(m) {
      let p = 0;
      if (m.key === 'stars' || m.key === 'followers') {
        const median = m.median || m.medianYTD || 50;
        p = cdfLogNormal(m.value / Math.max(median, 1), 1);
      } else if (m.key === 'commits') {
        const median = allCommits.value ? m.medianAll : m.medianYTD;
        p = cdfExponential(m.value / Math.max(median, 1), 1);
      } else {
        const median = m.median || 40;
        p = cdfExponential(m.value / Math.max(median, 1), 1);
      }
      return p * (m.weight || 1);
    }

    function loadExample() {
      const map = { commits: 339, prs: 90, issues: 47, stars: 15, followers: 12 };
      for (const m of metrics) m.value = map[m.key] ?? 0;
      allCommits.value = false;
    }

    function reset() {
      for (const m of metrics) m.value = 0;
      allCommits.value = false;
    }

  return { metrics, allCommits, score, percentile, contribution, loadExample, reset,
     commits, prs, issues, stars, followers, commitsMax, level, badgeStyle,
     commitsChart, prsChart, issuesChart, starsChart, followersChart, chartStatus,
     useStaticRange, staticRangeMax };
  }
}).mount('#app');
