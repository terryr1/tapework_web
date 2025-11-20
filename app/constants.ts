export const getLuminance = (color: string) => {
    let r, g, b;

    if (color.startsWith('#')) {
        // Hex format #RRGGBB or #RGB
        if (color.length === 7) {
            r = parseInt(color.substr(1, 2), 16);
            g = parseInt(color.substr(3, 2), 16);
            b = parseInt(color.substr(5, 2), 16);
        } else if (color.length === 4) {
            r = parseInt(color[1] + color[1], 16);
            g = parseInt(color[2] + color[2], 16);
            b = parseInt(color[3] + color[3], 16);
        }
    } else if (color.startsWith('rgb')) {
        // rgb(r, g, b) or rgba(r, g, b, a)
        const match = color.match(/\d+/g);
        if (match) {
            r = parseInt(match[0], 10);
            g = parseInt(match[1], 10);
            b = parseInt(match[2], 10);
        }
    }

    // Perceived brightness formula
    return (r * 299 + g * 587 + b * 114) / 1000;
}

export const primaryColor = "rgb(20,20,20)"; //"#312938";

//colors rgb(249,220,92), rgb(97, 110, 228), #f3722c, #43aa8b,rgb(238, 233, 206), #e5501e, '#446a6e', #413035, rgb(50, 50, 50)
export const textColor = getLuminance(primaryColor) > 150 ? 'black' : 'white';
