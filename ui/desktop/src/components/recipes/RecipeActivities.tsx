import MarkdownContent from '../MarkdownContent';

interface RecipeActivitiesProps {
  append: (text: string) => void;
  activities: string[];
}

const MESSAGE = /^message:/i;

/** Things to start with, which a job can bring along. */
export default function RecipeActivities({ append, activities }: RecipeActivitiesProps) {
  const intro = activities.find((activity) => MESSAGE.test(activity));
  return (
    <div className="b-openers">
      {intro && <MarkdownContent content={intro.replace(MESSAGE, '').trim()} />}
      {activities
        .filter((activity) => activity !== intro)
        .map((activity) => (
          <button key={activity} type="button" onClick={() => append(activity)}>
            {activity}
          </button>
        ))}
    </div>
  );
}
