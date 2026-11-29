/**
 * Copy for the collections that are really session types. A place collection (Montana, Utah)
 * is described well enough by its name; these are what someone in Bozeman searches for, so
 * they get their own heading, title, description and intro. Keyed by the collection name as
 * it appears in photos.json.
 *
 * Places stay broad (a town, a region) rather than naming spots: a named spot has to match the
 * `location` tags in photos.json, and a page that names one spot and shows another reads as
 * filler to a person and to a search engine.
 */
export interface CollectionCopy {
	heading: string;
	title: string;
	description: string;
	intro: string;
}

export const COLLECTION_COPY: Readonly<Record<string, CollectionCopy>> = {
	Graduations: {
		heading: 'Graduation & Senior Photos',
		title: 'Graduation & Senior Photos | Clicky Pete Photography',
		description:
			'Graduation and senior portraits: cap and gown on campus, or out somewhere that means something to you.',
		intro: 'Senior portraits in cap and gown on campus, or out somewhere that means something to you. Bring a place that is yours, or we can pick one together.',
	},
	Engagements: {
		heading: 'Bozeman Engagement Photos',
		title: 'Bozeman Engagement Photos | Clicky Pete Photography',
		description:
			'Engagement photos in Bozeman and around southwest Montana, from city parks to mountaintops. Bring a place that is yours, or pick one together.',
		intro: 'Engagement sessions around Bozeman and southwest Montana, from city parks to mountaintops. Bring a place that is yours, or we can pick one together.',
	},
};
