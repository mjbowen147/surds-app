/**
 * Evergreen Master Maths App — Content & World Registry
 * Clean Content × Medium separation so any Maths topic (KS1–KS4)
 * can plug into any Gameplay World (Netball, Skateboarding, Football, Rockets...).
 */
(function () {
  const STAGES = [
    { id: 'ks1', label: 'KS1', subtitle: 'Years 1–2' },
    { id: 'ks2', label: 'KS2', subtitle: 'Years 3–6' },
    { id: 'ks3', label: 'KS3', subtitle: 'Years 7–9' },
    { id: 'ks4', label: 'KS4', subtitle: 'GCSE / iGCSE / L2' }
  ];

  const STRANDS = [
    { id: 'number', label: 'Number' },
    { id: 'algebra', label: 'Algebra' },
    { id: 'geometry', label: 'Geometry & Measures' },
    { id: 'ratio', label: 'Ratio & Proportion' },
    { id: 'stats', label: 'Probability & Stats' }
  ];

  // Placeholder catalog entries so the Master Filter demonstrates full KS1–KS4 scaling
  const PLACEHOLDER_TOPICS = [
    { id: 'ks1-bonds', stage: 'ks1', strand: 'number', title: 'Number Bonds to 10 & 20', status: 'coming-soon', description: 'Rapid recall of pairs making 10 and 20.' },
    { id: 'ks1-times', stage: 'ks1', strand: 'number', title: '2, 5 & 10 Times Tables', status: 'coming-soon', description: 'Foundational multiplication fluency.' },
    { id: 'ks2-fractions', stage: 'ks2', strand: 'number', title: 'Equivalent & Adding Fractions', status: 'coming-soon', description: 'Visual bar models & fraction arithmetic.' },
    { id: 'ks2-area', stage: 'ks2', strand: 'geometry', title: 'Area & Perimeter', status: 'coming-soon', description: 'Rectilinear shapes, triangles & parallelograms.' },
    { id: 'ks3-algebra', stage: 'ks3', strand: 'algebra', title: 'Expanding & Factorising', status: 'coming-soon', description: 'Single brackets and collecting like terms.' },
    { id: 'ks3-ratio', stage: 'ks3', strand: 'ratio', title: 'Sharing in a Ratio', status: 'coming-soon', description: 'Bar-model ratio sharing & unitary method.' },
    { id: 'ks4-indices', stage: 'ks4', strand: 'number', title: 'Laws of Indices (Fractional & Negative)', status: 'coming-soon', description: 'Higher GCSE index laws & standard form.' },
    { id: 'ks4-quadratics', stage: 'ks4', strand: 'algebra', title: 'Solving Quadratics', status: 'coming-soon', description: 'Factorising, formula & completing the square.' },
    { id: 'ks4-trig', stage: 'ks4', strand: 'geometry', title: 'Exact Trig Values & SOHCAHTOA', status: 'coming-soon', description: 'Right-angled trigonometry & surd exact values.' }
  ];

  const PLACEHOLDER_WORLDS = [
    {
      id: 'skateboarding',
      title: 'Skate & Learn',
      emoji: '🛹',
      tagline: 'Grind rails & land kickflips',
      status: 'coming-soon'
    },
    {
      id: 'football',
      title: 'Penalty Shootout',
      emoji: '⚽',
      tagline: 'Bend free kicks into the top bin',
      status: 'coming-soon'
    },
    {
      id: 'rockets',
      title: 'Rocket Launch',
      emoji: '🚀',
      tagline: 'Fuel boosters & blast to Mars',
      status: 'coming-soon'
    }
  ];

  const topicsMap = new Map();
  const worldsMap = new Map();

  PLACEHOLDER_TOPICS.forEach(t => topicsMap.set(t.id, t));
  PLACEHOLDER_WORLDS.forEach(w => worldsMap.set(w.id, w));

  window.EvergreenRegistry = {
    STAGES,
    STRANDS,

    registerTopic(topicModule) {
      topicsMap.set(topicModule.id, { status: 'live', ...topicModule });
    },

    getTopic(id) {
      return topicsMap.get(id) || null;
    },

    listTopics(stageId, strandId) {
      const all = Array.from(topicsMap.values());
      return all.filter(t => {
        if (stageId && t.stage !== stageId) return false;
        if (strandId && strandId !== 'all' && t.strand !== strandId) return false;
        return true;
      }).sort((a, b) => (a.status === 'live' ? -1 : 1) - (b.status === 'live' ? -1 : 1));
    },

    registerWorld(worldModule) {
      worldsMap.set(worldModule.id, { status: 'live', ...worldModule });
    },

    getWorld(id) {
      return worldsMap.get(id) || null;
    },

    listWorlds() {
      return Array.from(worldsMap.values()).sort(
        (a, b) => (a.status === 'live' ? -1 : 1) - (b.status === 'live' ? -1 : 1)
      );
    }
  };
})();
