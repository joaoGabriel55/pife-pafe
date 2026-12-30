// Regras das cartas, iguais às de shared/cards.ts. Carta = 0 a 103: dois baralhos.
export function rankOf(card: i32): i32 {
    return card % 13;
}
export function suitOf(card: i32): i32 {
    return (card % 52) / 13;
}

export function isMeld(a: i32, b: i32, c: i32): bool {
    let r = [rankOf(a), rankOf(b), rankOf(c)];
    r.sort((x: i32, y: i32): i32 => x - y);
    let s = suitOf(a);
    let t = suitOf(b);
    let u = suitOf(c);
    if (r[0] == r[2]) {
        return s != t && t != u && s != u;
    }
    if (s != t || t != u) {
        return false;
    }
    return (r[1] == r[0] + 1 && r[2] == r[1] + 1) || (r[0] == 0 && r[1] == 11 && r[2] == 12); // Q-K-A
}

/** Quais posições fazem parte de um jogo de três vizinhas. */
export function melded(cards: i32[]): bool[] {
    let out: bool[] = [];
    for (let i = 0; i < cards.length; i++) {
        out.push(false);
    }
    for (let i = 0; i + 2 < cards.length; i++) {
        if (isMeld(cards[i], cards[i + 1], cards[i + 2])) {
            out[i] = out[i + 1] = out[i + 2] = true;
            i += 2;
        }
    }
    return out;
}

function best(cards: i32[]): i32[] {
    let top: i32[] = [];
    for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
            for (let k = j + 1; k < cards.length; k++) {
                if (!isMeld(cards[i], cards[j], cards[k])) {
                    continue;
                }
                // só cartas depois de i: cada conjunto de jogos é visitado uma vez
                let rest: i32[] = [];
                for (let n = i + 1; n < cards.length; n++) {
                    if (n != j && n != k) {
                        rest.push(cards[n]);
                    }
                }
                let tail = best(rest);
                if (tail.length + 3 > top.length) {
                    top = [cards[i], cards[j], cards[k]].concat(tail);
                }
            }
        }
    }
    return top;
}

/** Jogos prontos primeiro, o resto por naipe e valor. */
export function arrange(hand: i32[]): i32[] {
    let sorted = hand.slice(0);
    sorted.sort((a: i32, b: i32): i32 => (suitOf(a) - suitOf(b)) * 13 + rankOf(a) - rankOf(b));
    let out = best(sorted);
    for (let i = 0; i < sorted.length; i++) {
        if (!out.includes(sorted[i])) {
            out.push(sorted[i]);
        }
    }
    return out;
}
