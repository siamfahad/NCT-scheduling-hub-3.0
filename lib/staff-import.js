function excelDateToJSDate(serial) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30)); // Dec 30, 1899, 00:00:00 UTC
    const millisecondsPerDay = 24 * 60 * 60 * 1000;
    let date = new Date(excelEpoch.getTime() + serial * millisecondsPerDay);

    // Correct for Excel's 1900 leap year bug (Excel treats 1900 as a leap year, which it wasn't)
    // Serial 60 corresponds to Feb 29, 1900. Dates after this need correction.
    if (serial > 60) {
        // Epoch already accounts for the Excel leap-year convention. // Subtract one day
    }
    return date; // This Date object is in UTC
}

/**
 * Processes raw JSON data from an Excel sheet into a structured schedule format.
 * Assigns default start and end times to each staff entry.
 * @param {Array<Array<any>>} rawData The raw JSON data from the Excel sheet (array of arrays).
 * @returns {Array<Object>} An array of formatted schedule records.
 */
export const processExcelData = (rawData) => {
    const schedule = [];
    
    // Assuming the first row is headers and the second row contains week number and dates
    const headerRow = rawData[0]; // e.g., ['WEEK', 'Team', 'MON', 'TUE', ...]
    const dateRow = rawData[1];   // e.g., [1, undefined, 45663, 45664, ...]

    // Extract week number from the second row, first column
    const currentWeek = dateRow[0]; 

    // Map Excel column headers to their corresponding day strings and Excel serial dates
    const dayMapping = {};
    const dayNames = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    
    // Dynamically find column indices for MON, TUE, etc., from the first header row
    const monColIndex = headerRow.indexOf('MON');
    const tueColIndex = headerRow.indexOf('TUE');
    const wedColIndex = headerRow.indexOf('WED');
    const thuColIndex = headerRow.indexOf('THU');
    const friColIndex = headerRow.indexOf('FRI');

    // Populate dayMapping with JavaScript Date objects for each day, using Excel serial dates
    if (monColIndex !== -1 && (typeof dateRow[monColIndex] === 'number' || dateRow[monColIndex] instanceof Date)) dayMapping.MON = dateRow[monColIndex] instanceof Date ? dateRow[monColIndex] : excelDateToJSDate(dateRow[monColIndex]);
    if (tueColIndex !== -1 && (typeof dateRow[tueColIndex] === 'number' || dateRow[tueColIndex] instanceof Date)) dayMapping.TUE = dateRow[tueColIndex] instanceof Date ? dateRow[tueColIndex] : excelDateToJSDate(dateRow[tueColIndex]);
    if (wedColIndex !== -1 && (typeof dateRow[wedColIndex] === 'number' || dateRow[wedColIndex] instanceof Date)) dayMapping.WED = dateRow[wedColIndex] instanceof Date ? dateRow[wedColIndex] : excelDateToJSDate(dateRow[wedColIndex]);
    if (thuColIndex !== -1 && (typeof dateRow[thuColIndex] === 'number' || dateRow[thuColIndex] instanceof Date)) dayMapping.THU = dateRow[thuColIndex] instanceof Date ? dateRow[thuColIndex] : excelDateToJSDate(dateRow[thuColIndex]);
    if (friColIndex !== -1 && (typeof dateRow[friColIndex] === 'number' || dateRow[friColIndex] instanceof Date)) dayMapping.FRI = dateRow[friColIndex] instanceof Date ? dateRow[friColIndex] : excelDateToJSDate(dateRow[friColIndex]);

    // Define default start and end times for onsite schedule (e.g., 9 AM to 5 PM)
    // These times are in UTC to avoid local timezone issues during storage and retrieval.
    const DEFAULT_START_HOUR_UTC = 9; 
    const DEFAULT_END_HOUR_UTC = 17; 

    let currentTeam = null; // To track the current team for multi-row entries

    // Process data rows starting from the third row (index 2)
    for (let i = 2; i < rawData.length; i++) {
        const row = rawData[i];
        // The team name is in the second column of the raw data (index 1)
        const teamInRow = row[1]; 
        
        // If a team value is provided, update currentTeam
        if (teamInRow && typeof teamInRow === 'string' && teamInRow.trim() !== '') {
            currentTeam = teamInRow.trim();
        }
        
        // Skip row if no team info is available (e.g., empty rows or header rows already processed)
        if (!currentTeam) continue;

        // Iterate through days of the week to extract staff names
        dayNames.forEach(day => {
            const colIndex = headerRow.indexOf(day); // Get the column index for the current day
            if (colIndex !== -1) {
                const staffName = row[colIndex]; // Get staff name from the corresponding column
                
                // If a staff name exists for this day and it's a non-empty string
                if (staffName && typeof staffName === 'string' && staffName.trim() !== '') {
                    const baseDate = dayMapping[day]; // Get the base Date object for this day
                    
                    if (baseDate) {
                        // Create start and end datetime objects by combining the base date with default times (UTC)
                        const startDate = new Date(baseDate);
                        startDate.setUTCHours(DEFAULT_START_HOUR_UTC, 0, 0, 0); // Set to 9:00 AM UTC

                        const endDate = new Date(baseDate);
                        endDate.setUTCHours(DEFAULT_END_HOUR_UTC, 0, 0, 0);   // Set to 5:00 PM UTC

                        // Ensure dates are valid before pushing
                        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                            console.error(`Invalid date generated for ${staffName} on ${day}. Skipping entry.`);
                            return; // Skip this entry if dates are invalid
                        }

                        // Add the formatted record to the schedule
                        schedule.push({
                            week: currentWeek,
                            team: currentTeam,
                            day: day,
                            start_date: startDate.toISOString(), 
                            end_date: endDate.toISOString(),     
                            name: staffName.trim()
                        });
                    } else {
                        console.warn(`Date mapping not found for day: ${day} in week: ${currentWeek}. Skipping staff: ${staffName}`);
                    }
                }
            }
        });
    }

    // The schedule array now contains the fully formatted data with full start_date and end_date
    return schedule;
};

/**
 * Processes raw JSON data from a CSV file into a structured schedule format.
 * Assigns default start and end times to each staff entry and handles multiple names.
 * @param {Array<Object>} rawData The raw JSON data from the CSV file (array of objects).
 * @returns {Array<Object>} An array of formatted schedule records.
 */
export const processCsvData = (rawData) => {
    const schedule = [];
    const DEFAULT_START_HOUR_UTC = 9; 
    const DEFAULT_END_HOUR_UTC = 17; 

    rawData.forEach(row => {
        const { id, week, team, day, date, name } = row;

        // Basic validation for required fields
        if (!week || !team || !day || !date || !name) {
            console.warn(`Skipping CSV row due to missing required data: ${JSON.stringify(row)}`);
            return;
        }

        // Parse the date string from CSV (e.g., "2025-01-06")
        const baseDate = new Date(date); 
        if (isNaN(baseDate.getTime())) {
            console.warn(`Invalid date format in CSV for row: ${JSON.stringify(row)}. Skipping.`);
            return;
        }

        // Split multiple names if present (e.g., "Parth, Camille, Suba")
        const names = name.split(',').map(n => n.trim()).filter(n => n !== '');

        names.forEach(staffName => {
            const startDate = new Date(baseDate);
            startDate.setUTCHours(DEFAULT_START_HOUR_UTC, 0, 0, 0); // Set to 9:00 AM UTC

            const endDate = new Date(baseDate);
            endDate.setUTCHours(DEFAULT_END_HOUR_UTC, 0, 0, 0);   // Set to 5:00 PM UTC

            if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                console.error(`Invalid date generated for CSV entry: ${staffName} on ${date}. Skipping entry.`);
                return;
            }

            schedule.push({
                week: parseInt(week), // Ensure week is a number
                team: team,
                day: day,
                start_date: startDate.toISOString(), 
                end_date: endDate.toISOString(),     
                name: staffName
            });
        });
    });
    return schedule;
};
