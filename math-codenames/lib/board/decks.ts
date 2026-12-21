import type { DeckCode, MathTermDefinition, SpecificDeckCode } from "@/types/game";

export const DECK_NAMES: Record<DeckCode, string> = {
  random: "All 4 Decks Mixed",
  dual: "Deck 1: Double-Meaning Traps",
  analysis: "Deck 2: Algebra, Graphs & Calculus",
  geometry: "Deck 3: Geometry & Shapes",
  prob: "Deck 4: Numbers, Logic & Chance",
};

export const DECKS: Record<SpecificDeckCode, readonly MathTermDefinition[]> = {
  dual: [
    { word: "PRIME", ambiguous: true, def: "A whole number > 1 divisible only by 1 and itself (2, 3, 5, 7...), or 'first/best' in everyday speech." },
    { word: "ROOT", ambiguous: true, def: "A value where a function equals zero, or an n-th radical (√x) reversing a power." },
    { word: "POWER", ambiguous: true, def: "Repeated multiplication written with an exponent (aⁿ), like 2³ = 8." },
    { word: "BASE", ambiguous: true, def: "The bottom side of a shape, the number raised to an exponent, or the counting system (base-10, base-2)." },
    { word: "DEGREE", ambiguous: true, def: "A unit for measuring angles (360° in a circle), or the highest exponent in a polynomial." },
    { word: "NORMAL", ambiguous: true, def: "A line perpendicular to a surface, or the classic symmetric bell-shaped probability curve." },
    { word: "MEAN", ambiguous: true, def: "The arithmetic average of a list of numbers—sum divided by count." },
    { word: "RANGE", ambiguous: true, def: "The difference between the largest and smallest data values, or the set of outputs of a function." },
    { word: "ORDER", ambiguous: true, def: "The arrangement of numbers, the size of a matrix/group, or the rules of operations (BODMAS)." },
    { word: "POINT", ambiguous: true, def: "An exact location in space with no size, or the decimal separator in a number." },
    { word: "PLANE", ambiguous: true, def: "A flat two-dimensional surface extending infinitely in all directions." },
    { word: "SCALE", ambiguous: true, def: "A ratio that enlarges or shrinks a shape, or the numbered markings along a graph axis." },
    { word: "SIGN", ambiguous: true, def: "Indicates whether a number is positive (+) or negative (-)." },
    { word: "TERM", ambiguous: true, def: "A single number, variable, or product separated by + or - in an algebraic expression." },
    { word: "SERIES", ambiguous: true, def: "The sum of the terms of a sequence, such as 1 + 1/2 + 1/4 + ..." },
    { word: "FIELD", ambiguous: true, def: "A number system where you can add, subtract, multiply, and divide freely (like real numbers)." },
    { word: "RING", ambiguous: true, def: "A circular band between two concentric circles (annulus), or an algebraic set with + and ×." },
    { word: "GROUP", ambiguous: true, def: "A set with an operation that has an identity and inverses, describing symmetry." },
    { word: "LIMIT", ambiguous: true, def: "The value a function or sequence gets closer and closer to as the input approaches a target." },
    { word: "FACTOR", ambiguous: true, def: "A number or expression that divides another evenly with no remainder." },
    { word: "SQUARE", ambiguous: true, def: "A four-sided regular polygon with right angles, or a number multiplied by itself (x²)." },
    { word: "CUBE", ambiguous: true, def: "A 3D shape with six equal square faces, or a number raised to the third power (x³)." },
    { word: "ORIGIN", ambiguous: true, def: "The starting point (0, 0) where the x-axis and y-axis cross on a coordinate graph." },
    { word: "CHORD", ambiguous: true, def: "A straight line segment whose endpoints both lie on the circumference of a circle." },
    { word: "INDEX", ambiguous: true, def: "Another name for an exponent/power, or the position label of a term in a sequence." },
  ],
  analysis: [
    { word: "SLOPE", ambiguous: true, def: "A number measuring how steep a straight line is (rise over run, m = Δy / Δx)." },
    { word: "CURVE", ambiguous: true, def: "A smooth, continuously bending line drawn on a graph or plane." },
    { word: "TANGENT", ambiguous: true, def: "A line that just touches a curve at one point, or the trig ratio sin(θ) / cos(θ)." },
    { word: "GRAPH", ambiguous: true, def: "A visual plot of points and curves on axes, or a network of vertices and edges." },
    { word: "AXIS", ambiguous: true, def: "A reference line (like the x-axis or y-axis) used to measure coordinates or symmetry." },
    { word: "WAVE", ambiguous: true, def: "A repeating periodic curve like a sine or cosine graph oscillating smoothly up and down." },
    { word: "SINE", ambiguous: false, def: "Trigonometric function equal to opposite divided by hypotenuse in a right triangle." },
    { word: "COSINE", ambiguous: false, def: "Trigonometric function equal to adjacent divided by hypotenuse in a right triangle." },
    { word: "LOG", ambiguous: true, def: "Logarithm—the exponent to which a base must be raised to produce a given number." },
    { word: "EXPONENT", ambiguous: false, def: "The superscript number showing how many times a base is multiplied by itself." },
    { word: "VARIABLE", ambiguous: false, def: "A letter or symbol (like x or y) representing an unknown or changing quantity." },
    { word: "CONSTANT", ambiguous: false, def: "A fixed value that does not change in an equation or expression." },
    { word: "EQUATION", ambiguous: false, def: "A mathematical statement asserting that two expressions are equal using an '=' sign." },
    { word: "FORMULA", ambiguous: false, def: "A concise rule written in symbols linking quantities, like A = πr²." },
    { word: "FUNCTION", ambiguous: true, def: "A rule assigning each input value exactly one output value, written f(x)." },
    { word: "DERIVATIVE", ambiguous: false, def: "The instantaneous rate of change or slope of a function at any given point." },
    { word: "INTEGRAL", ambiguous: false, def: "The accumulated total or area under a curve between two points." },
    { word: "MATRIX", ambiguous: true, def: "A rectangular grid of numbers arranged in rows and columns used in linear algebra." },
    { word: "VECTOR", ambiguous: true, def: "A quantity with both magnitude (length) and direction, often drawn as an arrow." },
    { word: "INVERSE", ambiguous: true, def: "An operation or function that reverses the effect of another (like + and -, or f and f⁻¹)." },
    { word: "PARABOLA", ambiguous: false, def: "A symmetrical U-shaped curve formed by graphing a quadratic equation like y = x²." },
    { word: "ASYMPTOTE", ambiguous: false, def: "A line that a curve approaches closer and closer to without ever actually touching." },
    { word: "MAXIMUM", ambiguous: false, def: "The highest peak value a function reaches on an interval." },
    { word: "MINIMUM", ambiguous: false, def: "The lowest valley value a function reaches on an interval." },
    { word: "INFINITY", ambiguous: true, def: "The concept of something boundless and larger than any finite number (∞)." },
  ],
  geometry: [
    { word: "CIRCLE", ambiguous: false, def: "All points in a plane at a fixed distance (radius) from a center point." },
    { word: "RADIUS", ambiguous: false, def: "The straight-line distance from the center of a circle or sphere to its outer edge." },
    { word: "DIAMETER", ambiguous: false, def: "A straight line passing through a circle's center from one side to the other (2 × radius)." },
    { word: "ANGLE", ambiguous: true, def: "The amount of turn between two rays meeting at a common vertex, measured in degrees or radians." },
    { word: "TRIANGLE", ambiguous: false, def: "A three-sided polygon whose interior angles always add up to 180°." },
    { word: "POLYGON", ambiguous: false, def: "A closed 2D shape made of straight line segments, like a pentagon or hexagon." },
    { word: "PRISM", ambiguous: false, def: "A 3D solid with two identical parallel polygon ends connected by flat rectangular sides." },
    { word: "CONE", ambiguous: false, def: "A 3D shape tapering smoothly from a flat circular base to a single sharp apex." },
    { word: "SPHERE", ambiguous: false, def: "A perfectly round 3D ball where every surface point is equidistant from the center." },
    { word: "CYLINDER", ambiguous: false, def: "A 3D tube with two parallel circular bases connected by a curved surface." },
    { word: "PYRAMID", ambiguous: false, def: "A 3D solid with a polygon base and triangular faces meeting at one top point." },
    { word: "VERTEX", ambiguous: true, def: "A corner point where two edges meet, or the turning point of a parabola." },
    { word: "EDGE", ambiguous: true, def: "A line segment where two faces of a 3D shape meet, or a connection between nodes in a graph." },
    { word: "FACE", ambiguous: true, def: "Any flat 2D polygonal surface forming part of the boundary of a 3D solid." },
    { word: "ARC", ambiguous: true, def: "A smooth curved portion of the circumference of a circle." },
    { word: "SECTOR", ambiguous: false, def: "A pie-slice region of a circle bounded by two radii and an arc." },
    { word: "PARALLEL", ambiguous: true, def: "Lines or planes that stay the exact same distance apart and never intersect." },
    { word: "SYMMETRY", ambiguous: true, def: "Balanced similarity where a shape looks unchanged after reflection or rotation." },
    { word: "PERIMETER", ambiguous: false, def: "The total distance around the outer boundary of a 2D shape." },
    { word: "AREA", ambiguous: false, def: "The amount of flat 2D surface enclosed inside the boundary of a shape." },
    { word: "VOLUME", ambiguous: true, def: "The amount of 3D space occupied inside a solid object." },
    { word: "DIAGONAL", ambiguous: true, def: "A straight segment joining two non-adjacent corners of a polygon, or the main entries of a matrix." },
    { word: "HYPOTENUSE", ambiguous: false, def: "The longest side of a right-angled triangle, directly opposite the 90° angle." },
    { word: "SPIRAL", ambiguous: false, def: "A curve winding outward around a central point at a steadily increasing distance." },
    { word: "FRACTAL", ambiguous: false, def: "A detailed geometric pattern that repeats its own shape at smaller and smaller scales." },
  ],
  prob: [
    { word: "ZERO", ambiguous: true, def: "The additive identity (0), separating positive and negative numbers, or a root of a function." },
    { word: "PI", ambiguous: false, def: "The famous irrational constant ≈ 3.14159, equal to a circle's circumference divided by its diameter." },
    { word: "EVEN", ambiguous: true, def: "An integer divisible by 2, or a function symmetric across the y-axis: f(-x) = f(x)." },
    { word: "ODD", ambiguous: true, def: "An integer not divisible by 2, or a function symmetric around the origin: f(-x) = -f(x)." },
    { word: "RATIO", ambiguous: true, def: "A comparison showing how many times one quantity contains another (written a : b)." },
    { word: "PERCENT", ambiguous: false, def: "A ratio expressed out of 100, denoted with the % symbol." },
    { word: "FRACTION", ambiguous: false, def: "A part of a whole written as a numerator over a nonzero denominator (a/b)." },
    { word: "DECIMAL", ambiguous: false, def: "A base-10 number using a dot to represent tenths, hundredths, and smaller parts." },
    { word: "INTEGER", ambiguous: false, def: "Any positive or negative whole number, including zero (..., -2, -1, 0, 1, 2, ...)." },
    { word: "MEDIAN", ambiguous: true, def: "The middle value in a sorted dataset, or a triangle line from a vertex to the opposite midpoint." },
    { word: "MODE", ambiguous: true, def: "The value that appears most frequently in a set of data." },
    { word: "AVERAGE", ambiguous: false, def: "A single central value summarizing a dataset, most commonly the arithmetic mean." },
    { word: "DICE", ambiguous: false, def: "Classic 6-sided randomizing cubes used to study uniform probability and expected value." },
    { word: "COIN", ambiguous: false, def: "A two-outcome (heads/tails) trial modeling a 50-50 Bernoulli random event." },
    { word: "ODDS", ambiguous: true, def: "The ratio of the probability that an event happens to the probability that it does not." },
    { word: "CHANCE", ambiguous: false, def: "The likelihood or probability that a random event will occur." },
    { word: "SAMPLE", ambiguous: true, def: "A smaller subset selected from a larger population to estimate statistics." },
    { word: "BELL", ambiguous: true, def: "The iconic bell-shaped curve of the normal distribution, peaking at the mean." },
    { word: "SET", ambiguous: true, def: "A well-defined collection of distinct objects or numbers enclosed in curly braces { }." },
    { word: "UNION", ambiguous: false, def: "The combined set (A ∪ B) containing every element that belongs to A, B, or both." },
    { word: "SUBSET", ambiguous: false, def: "A set whose elements are all contained inside another larger set (A ⊆ B)." },
    { word: "VENN", ambiguous: false, def: "Overlapping circles diagramming logical relationships, unions, and intersections between sets." },
    { word: "LOGIC", ambiguous: false, def: "Formal reasoning using true/false statements, AND/OR/NOT operators, and valid deductions." },
    { word: "PROOF", ambiguous: false, def: "A rigorous step-by-step logical argument showing a mathematical statement is always true." },
    { word: "FIBONACCI", ambiguous: false, def: "The famous sequence 1, 1, 2, 3, 5, 8, 13... where each number is the sum of the previous two." },
  ],
};

export const ALL_TERMS: readonly MathTermDefinition[] = [
  ...DECKS.dual,
  ...DECKS.analysis,
  ...DECKS.geometry,
  ...DECKS.prob,
];

export function isValidDeckCode(value: string): value is DeckCode {
  return value in DECK_NAMES;
}

export function getDeckTerms(deckCode: DeckCode): MathTermDefinition[] {
  if (!isValidDeckCode(deckCode)) {
    throw new Error(`Invalid deck code: ${String(deckCode)}`);
  }

  const terms =
    deckCode === "random" ? [...ALL_TERMS] : [...DECKS[deckCode]];

  const uniqueWords = new Set(terms.map((t) => t.word.trim().toUpperCase()));
  if (uniqueWords.size < 25) {
    throw new Error(`Deck "${deckCode}" provides fewer than 25 unique terms.`);
  }

  return terms;
}