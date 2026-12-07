// Display names for lowercase skill/sector keys.
const PRETTY = { 'node.js': 'Node.js', javascript: 'JavaScript', typescript: 'TypeScript', react: 'React', 'react native': 'React Native',
  mongodb: 'MongoDB', postgresql: 'PostgreSQL', mysql: 'MySQL', sql: 'SQL', aws: 'AWS', gcp: 'GCP', api: 'APIs', 'rest api': 'REST APIs',
  express: 'Express', html: 'HTML', css: 'CSS', python: 'Python', java: 'Java', go: 'Go', kotlin: 'Kotlin', graphql: 'GraphQL',
  'machine learning': 'machine learning', llm: 'LLMs', iot: 'IoT', ev: 'EVs', 'b2b saas': 'B2B SaaS', devtools: 'developer tools', d2c: 'D2C' };
const pretty = s => PRETTY[s] || s;
const joinAnd = arr => arr.length < 2 ? (arr[0] || '') : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`;

module.exports = { pretty, joinAnd, PRETTY };
