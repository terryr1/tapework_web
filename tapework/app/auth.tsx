import React, { useState } from "react";
import {
    View,
    TextInput,
    StatusBar,
    Linking,
    Text,
    StyleSheet,
    TouchableOpacity,
    Alert,
    TouchableWithoutFeedback,
    Keyboard,
} from "react-native";
// import { defineAuth } from "@aws-amplify/backend"
// import { SafeAreaView } from "navifat";
// import AuthController from "../Controllers/AuthController";
// import { Notifications } from "expo";
// import * as Permissions from "expo-permissions";
// import AsyncStorage from "@react-native-community/async-storage";
// import Constants from "../Constants";

const textColor = 'black';

export default function Auth() {

    const [email, setEmail] = useState('');

    const auth = defineAuth({
        loginWith: {
          email: true,
        },
      })


    const loginScreen = () => {
        return (
            <>
                <Text style={style.mainText}>Enter your email to login or sign up:</Text>
                <View style={style.inputView}>
                    <TextInput
                        keyboardType="email-address"
                        style={style.inputText}
                        onChangeText={newText => setEmail(newText)}
                        value={email}
                        placeholder="Type email here..."
                        placeholderTextColor={textColor}
                    />
                </View>
                <TouchableOpacity style={style.button}>
                    {/* onPress={this.verifyEmail}> */}
                    <Text style={style.buttonText}>CONTINUE</Text>
                </TouchableOpacity>
            </>)
    }

    return <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={style.container}>
            {/* <StatusBar backgroundColor={Constants.backgroundColor} barStyle="light-content" /> */}
            {loginScreen()}
        </View>
    </TouchableWithoutFeedback>
}

const style = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    mainText: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        color: textColor,
        fontSize: 23,
    },
    inputView: {
        paddingVertical: 25,
        paddingHorizontal: 5,
        width: "80%",
        height: 35,
        justifyContent: "center",
    },
    inputText: {
        height: 50,
        fontSize: 18,
        color: textColor,
    },
    buttonText: {
        color: textColor,
        lineHeight: 50,
        fontSize: 18,
    },
    button: {
        marginTop: 30,
        paddingHorizontal: 5,
        marginBottom: 150,
        width: "80%",
        height: 35,
        alignItems: "flex-end",
        justifyContent: "center",
    },
});

//   constructor(props) {
//     super();
//     this.enteredEmail = "";
//     this.state = {
//       email: "",
//       user: null,
//       url: "",
//       currentStep: this.stepOne,
//     };
//   }

//   registerForPushNotifications = async () => {
//     const { status } = await Permissions.getAsync(Permissions.NOTIFICATIONS);
//     let finalStatus = status;

//     if (status !== "granted") {
//       const { status } = await Permissions.askAsync(Permissions.NOTIFICATIONS);
//       finalStatus = status;
//     }

//     if (finalStatus !== "granted") {
//       return;
//     }

//     let token = await Notifications.getExpoPushTokenAsync();
//     console.log("adding token?");
//     AuthController.shared.addNotificationToken(token);
//     AsyncStorage.setItem("notification_permission", "granted");
//   };

//   componentDidUpdate = async () => {
//     if (this.state.user) {
//       this.props.navigation.replace("Main", { uid: this.state.user.uid });
//     }
//   };

//   componentDidMount = () => {
//     AsyncStorage.clear();
//     this._unsubscribeFocus = this.props.navigation.addListener("focus", () => {
//       AuthController.shared.checkForAuthentication((user) => {
//         if (user) {
//           this.setState({ user: user }, this.registerForPushNotifications);
//         }
//       });
//       Linking.addEventListener("url", (event) => {
//         AuthController.shared.confirmLink(this.enteredEmail, event.url);
//       });
//     });

//     this._unsubscribeBlur = this.props.navigation.addListener("blur", () => {
//       AuthController.shared.stopCheckForAuthentication();
//     });
//   };

//   componentWillUnmount = () => {
//     this._unsubscribeFocus();
//     this._unsubscribeBlur();
//   };

//   onChangeEmail = (val) => {
//     this.setState({ email: val });
//   };

//   onChangeUrl = (val) => {
//     this.setState({ url: val });
//   };

//   sendVerification = async () => {
//     this.enteredEmail = this.state.email;
//     AuthController.shared
//       .sendVerification(this.enteredEmail)
//       .then(() => this.setState({ currentStep: this.stepTwo }))
//       .catch((err) => Alert.alert("Uh oh", err.message));
//   };

//   stepThree = () => {
//     return (
//       <>
//         <Text style={style.mainText}>Copy the link sent to your email and enter it here:</Text>
//         <View style={style.inputView}>
//           <TextInput
//             style={{ ...style.inputText }}
//             onChangeText={this.onChangeUrl}
//             value={this.state.url}
//             placeholder="Paste link here..."
//             placeholderTextColor="white"
//           />
//         </View>
//         <TouchableOpacity
//           style={{ ...style.button, marginBottom: 10 }}
//           onPress={() => AuthController.shared.confirmLink(this.enteredEmail, this.state.url)}
//         >
//           <Text style={style.buttonText}>VERIFY</Text>
//         </TouchableOpacity>
//         <TouchableOpacity
//           style={{ ...style.button }}
//           onPress={() => this.setState({ currentStep: this.stepTwo, url: "" })}
//         >
//           <Text style={style.buttonText}>GO BACK</Text>
//         </TouchableOpacity>
//       </>
//     );
//   };

//   stepTwo = () => {
//     return (
//       <>
//         <Text style={style.mainText}>
//           Click the link we sent to your email to continue. Check your spam if you don't see the email after a few
//           minutes.
//         </Text>
//         <TouchableOpacity
//           style={{ ...style.button, marginBottom: 10 }}
//           onPress={() => this.setState({ currentStep: this.stepThree })}
//         >
//           <Text style={style.buttonText}>ENTER LINK MANUALLY</Text>
//         </TouchableOpacity>
//         <TouchableOpacity style={{ ...style.button }} onPress={() => this.setState({ currentStep: this.stepOne })}>
//           <Text style={style.buttonText}>GO BACK</Text>
//         </TouchableOpacity>
//       </>
//     );
//   };



// const style = StyleSheet.create({
//   container: {
//     flex: 1,
//     alignItems: "center",
//     justifyContent: "center",
//     backgroundColor: Constants.backgroundColor,
//   },
//   mainText: {
//     paddingVertical: 25,
//     paddingHorizontal: 5,
//     width: "80%",
//     color: Constants.mainTextColor,
//     fontSize: 23,
//   },
//   inputView: {
//     paddingVertical: 25,
//     paddingHorizontal: 5,
//     width: "80%",
//     height: 35,
//     justifyContent: "center",
//   },
//   inputText: {
//     height: 50,
//     fontSize: 18,
//     color: Constants.mainTextColor,
//   },
//   buttonText: {
//     color: Constants.accentColorOne,
//     lineHeight: 50,
//     fontSize: 18,
//   },
//   button: {
//     marginTop: 30,
//     paddingHorizontal: 5,
//     marginBottom: 150,
//     width: "80%",
//     height: 35,
//     alignItems: "flex-end",
//     justifyContent: "center",
//   },
// });