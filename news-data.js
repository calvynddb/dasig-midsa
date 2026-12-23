// Read-only fixtures for a local preview. No records are created in the editor.
const MIDSA_NEWS = {
  sample: true,
  categories: [
    { slug: 'announcements', name: 'Announcements' },
    { slug: 'events', name: 'Events' },
    { slug: 'community', name: 'Community' }
  ],
  articles: [
    {
      slug: 'welcome-back-scholars', title: 'A field guide to your first week as a scholar',
      category: 'announcements', featured: true, publishedAt: '2026-12-15',
      author: 'MIDSA Editorial',
      excerpt: 'From finding a study group to knowing who handles scholarship questions, here’s where to start at MSU-IIT.',
      body: 'The best thing to bring to your first week is a short list of questions. Start with the places you need to find, the people you want to meet and the things you need to confirm.\n\n## Find your people\n\nAsk another scholar in your program which course they found hardest in their first semester. It’s a good way to start a conversation and find a study partner.\n\n## Keep the right contacts handy\n\nUse **Resources** for scholarship information and **Help Desk** for questions about MIDSA activities. Keep personal records out of group chats.'
    },
    {
      slug: 'scholars-gathering', title: 'Inside the scholars’ general assembly',
      category: 'events', publishedAt: '2026-12-10', author: 'MIDSA Events',
      excerpt: 'Scholars compared notes on campus life and proposed projects for the coming term.',
      body: 'Each table at the assembly opened with one question. What would have made your first semester easier?\n\n## From tables to teams\n\nThe answers ranged from a list of quiet study spaces to a way to find lab partners. Small groups sketched out how they would try each idea with one class before opening it to the wider campus.'
    },
    {
      slug: 'peer-tutoring-sessions', title: 'How peer tutors make calculus click',
      category: 'community', publishedAt: '2026-12-04', author: 'MIDSA Academics',
      excerpt: 'One graph, three approaches and a room full of questions at a peer-led review session.',
      body: 'The session began with a sketch of a curve and a challenge to explain its slope without using a formula. One group drew a road. Another traced a rolling ball.\n\n## Try a different explanation\n\nPartners traded sketches and took turns explaining the same problem. The tutors waited until everyone had a picture in mind before introducing the notation.'
    },
    {
      slug: 'outreach-science', title: 'A pocket science lab for an afternoon of outreach',
      category: 'community', publishedAt: '2026-11-28', author: 'MIDSA Community',
      excerpt: 'Volunteers turned paper, string and ordinary classroom supplies into hands-on experiments.',
      body: 'The challenge was to fit a whole science workshop into a small bag. Volunteers chose activities that students could repeat using materials they already had at home.\n\n## A question before each trial\n\nWhich paper bridge holds the most coins? Students made a prediction, folded their own designs and compared the results.'
    },
    {
      slug: 'research-forum', title: 'Three minutes to explain a research project',
      category: 'events', publishedAt: '2026-11-19', author: 'MIDSA Events',
      excerpt: 'A student forum pairs researchers with an audience from outside their field.',
      body: 'Speakers had three minutes and one slide to describe the problem behind a research project. The first question came from someone in a different department.\n\n## What stayed with the audience\n\nAfter each talk, listeners wrote down the one idea they would explain to a friend. The speakers used those notes to sharpen their introductions.'
    },
    {
      slug: 'reading-circle', title: 'Campus reading circle invites book suggestions',
      category: 'announcements', publishedAt: '2026-11-05', author: 'MIDSA Editorial',
      excerpt: 'The reading list brings together science writing, local history and stories from Mindanao.',
      body: 'A good choice for a reading circle gives the group a question to take home. A chapter, an essay or a short story can be enough for a full discussion.\n\n## Choosing a title\n\nLook for a text that classmates can borrow or read freely. Include a sentence about why another scholar might want to pick it up.'
    },
    {
      slug: 'river-notebook', title: 'What lives along the Mandulog River?',
      category: 'community', publishedAt: '2026-10-24', author: 'MIDSA Community',
      excerpt: 'A morning walk in Iligan turns into a field lesson on identifying birds by sound.',
      body: 'The first entry in the notebook was a sound. Before anyone spotted a bird, two students had already sketched the rhythm of its call.\n\n## Comparing notes\n\nBack on campus, the group compared their notes with recordings and marked the calls they could identify. The rest went on a list for the next walk.'
    },
    {
      slug: 'lab-notebooks', title: 'Inside a scholar’s lab notebook',
      category: 'events', publishedAt: '2026-10-15', author: 'MIDSA Academics',
      excerpt: 'Senior scholars share the small details that make an experiment easier to repeat.',
      body: 'Each speaker brought a page from an old lab notebook. The most useful notes were often in the margins, next to a crossed-out number or a quick sketch of an instrument.\n\n## A second pair of eyes\n\nPartners traded pages and listed the steps they could recreate. A missing unit was enough to stop one group at the first step.'
    },
    {
      slug: 'study-map', title: 'Where to study between classes',
      category: 'announcements', publishedAt: '2026-10-03', author: 'MIDSA Editorial',
      excerpt: 'A student map tracks quiet corners, group tables and power outlets around campus.',
      body: 'A spare hour between classes can disappear while you look for a seat. Scholars started a handwritten map with the places they use for short study breaks.\n\n## Adding a spot\n\nEach entry includes the best time to visit and whether a group can talk without disturbing other students.'
    }
  ].map(article => ({ ...article, placeholder: true }))
};
