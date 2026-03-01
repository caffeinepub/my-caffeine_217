import Map "mo:core/Map";
import List "mo:core/List";
import Text "mo:core/Text";
import Iter "mo:core/Iter";

actor {
  type HistoryEntry = {
    savedAt : Text;
    value : Float;
  };

  type DayData = {
    date : Text;
    history : List.List<HistoryEntry>;
  };

  var days = Map.empty<Text, DayData>();

  public shared ({ caller }) func saveDayEntry(date : Text, value : Float, savedAt : Text) : async () {
    let newEntry = {
      savedAt;
      value;
    };

    switch (days.get(date)) {
      case (null) {
        let newDayData = {
          date;
          history = List.empty<HistoryEntry>();
        };
        newDayData.history.add(newEntry);
        days.add(date, newDayData);
      };
      case (?existingDayData) {
        existingDayData.history.add(newEntry);
      };
    };
  };

  public shared ({ caller }) func clearDay(date : Text) : async () {
    switch (days.get(date)) {
      case (null) { () };
      case (?_) {
        days.remove(date);
      };
    };
  };

  public shared ({ caller }) func resetAll() : async () {
    days := Map.empty<Text, DayData>();
  };

  public query ({ caller }) func getAllData() : async [(Text, [HistoryEntry])] {
    days.entries().map(func((d, dayData)) { (d, dayData.history.toArray()) }).toArray();
  };
};
