/**
 * Copy for the collections that are really session types. A place collection (Montana, Utah)
 * is described well enough by its name; these are what someone in Bozeman searches for, so
 * they get their own heading, title, description and intro. Keyed by the collection name as
 * it appears in photos.json.
 *
 * The places named here are where these sessions were actually shot — they come from the
 * `location` tags in photos.json. Keep it that way: naming a spot nobody was photographed at
 * reads as filler to a person and to a search engine.
 */
export interface CollectionCopy {
	heading: string;
	title: string;
	description: string;
	intro: string;
}

export const COLLECTION_COPY: Readonly<Record<string, CollectionCopy>> = {
	Graduations: {
		heading: 'Bozeman Graduation & Senior Photos',
		title: 'Bozeman Graduation & Senior Photos | Clicky Pete Photography',
		description:
			'Graduation and senior portraits in Bozeman, Montana: cap and gown on the Montana State campus, or out in the Gallatin Valley.',
		intro: 'Cap and gown on the Montana State campus, senior portraits out toward Gallatin Gateway, or somewhere that means something to you. These are graduation sessions from around Bozeman, along with earlier ones from Washington State in Pullman.',
	},
	Engagements: {
		heading: 'Bozeman Engagement Photos',
		title: 'Bozeman Engagement Photos | Clicky Pete Photography',
		description:
			'Engagement photos in Bozeman and southwest Montana: Glen Lake Rotary Park, Drinking Horse Mountain, Missouri Headwaters State Park and Lone Mountain in Big Sky.',
		intro: 'Engagement sessions around Bozeman and southwest Montana: in town at Glen Lake Rotary Park and Drinking Horse Mountain, out at Missouri Headwaters State Park, and up on Lone Mountain in Big Sky. Bring a place that is yours, or we can pick one together.',
	},
};
